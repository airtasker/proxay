import fs from "fs-extra";
import yaml from "js-yaml";
import path from "path";
import {
  compressBuffer,
  convertHttpContentEncodingToCompressionAlgorithm,
} from "./compression";
import {
  getHttpBodyDecoded,
  getHttpContentEncoding,
  HttpRequest,
  HttpResponse,
} from "./http";
import { PersistedBuffer, PersistedTapeRecord, TapeRecord } from "./tape";

/**
 * Persistence layer to save tapes to disk and read them from disk.
 */
export class Persistence {
  constructor(
    private readonly tapeDir: string,
    private readonly redactHeaders: string[],
    private readonly redactBodyFields: string[],
  ) {}

  /**
   * Saves the tape to disk.
   */
  saveTapeToDisk(tapeName: string, tapeRecords: TapeRecord[]) {
    const persistedTapeRecords = tapeRecords
      .map(this.redact, this)
      .map(persistTape);
    const tapePath = this.getTapePath(tapeName);
    fs.ensureDirSync(path.dirname(tapePath));
    fs.writeFileSync(
      tapePath,
      yaml.dump({
        http_interactions: persistedTapeRecords,
      }),
      "utf8",
    );
  }

  /**
   * Returns a redacted copy of the given record. The record itself keeps its
   * values, because the server still sends its response to the client.
   */
  private redact(record: TapeRecord): TapeRecord {
    const redacted: TapeRecord = {
      request: { ...record.request, headers: { ...record.request.headers } },
      response: { ...record.response, headers: { ...record.response.headers } },
    };
    redactRequestHeaders(redacted, this.redactHeaders);
    redactRecordBodyFields(redacted, this.redactBodyFields);
    return redacted;
  }

  /**
   * Loads the tape from disk.
   */
  loadTapeFromDisk(tapeName: string): TapeRecord[] {
    const tapePath = this.getTapePath(tapeName);
    if (!fs.existsSync(tapePath)) {
      throw new Error(`No tape found with name ${tapeName}`);
    }
    const persistedTapeRecords = (
      yaml.load(fs.readFileSync(tapePath, "utf8")) as Record<string, any>
    ).http_interactions as PersistedTapeRecord[];
    return persistedTapeRecords.map(reviveTape);
  }

  /**
   * Returns whether a tape file exists on disk.
   */
  tapeExistsOnDisk(tapeName: string): boolean {
    return fs.existsSync(this.getTapePath(tapeName));
  }

  /**
   * Deletes the tape file from disk if it exists.
   */
  deleteTapeFromDisk(tapeName: string) {
    const tapePath = this.getTapePath(tapeName);
    if (fs.existsSync(tapePath)) {
      fs.removeSync(tapePath);
    }
  }

  isTapeNameValid(tapeName: string): boolean {
    return !path
      .relative(this.tapeDir, path.join(this.tapeDir, tapeName))
      .startsWith("../");
  }

  /**
   * Returns the tape's path on disk.
   */
  private getTapePath(tapeName: string) {
    return path.join(this.tapeDir, `${tapeName}.yml`);
  }
}

/**
 * Redacts the headers of the given record based on the provided array of headers to redact
 */
export function redactRequestHeaders(
  record: TapeRecord,
  redactHeaders: string[],
) {
  redactHeaders.forEach((header) => {
    if (record.request.headers[header]) {
      record.request.headers[header] = "XXXX";
    }
  });
}

/**
 * Redacts JSON body fields in request and response bodies
 */
export function redactRecordBodyFields(
  record: TapeRecord,
  redactFields: string[],
) {
  if (redactFields.length === 0) {
    return;
  }

  record.request.body = redactHttpBodyFields(record.request, redactFields);

  const responseBody = redactHttpBodyFields(record.response, redactFields);
  if (responseBody !== record.response.body) {
    record.response.body = responseBody;
    // The header holds the length of the upstream body. A replay that sent it
    // with the redacted body would promise more bytes than it sends.
    delete record.response.headers["content-length"];
  }
}

/**
 * Redacts fields in the JSON body of a request or response. The body is
 * decoded from its content-encoding first and encoded the same way afterwards.
 * A body that is not JSON, or that holds none of the fields, is returned as is.
 */
function redactHttpBodyFields(
  r: HttpRequest | HttpResponse,
  redactFields: string[],
): Buffer {
  if (!r.body || r.body.length === 0) {
    return r.body;
  }

  try {
    const compressionAlgorithm =
      convertHttpContentEncodingToCompressionAlgorithm(
        getHttpContentEncoding(r),
      );
    const parsed = JSON.parse(getHttpBodyDecoded(r).toString("utf8"));
    if (!redactObjectFields(parsed, redactFields)) {
      return r.body;
    }
    return compressBuffer(
      compressionAlgorithm,
      Buffer.from(JSON.stringify(parsed), "utf8"),
    );
  } catch (e) {
    // The body is not JSON, or its content-encoding is not supported.
    return r.body;
  }
}

/**
 * Recursively redacts fields in an object or array. Returns whether it
 * redacted at least one field.
 */
function redactObjectFields(obj: any, redactFields: string[]): boolean {
  if (typeof obj !== "object" || obj === null) {
    return false;
  }

  if (Array.isArray(obj)) {
    return obj
      .map((item) => redactObjectFields(item, redactFields))
      .some((redacted) => redacted);
  }

  let redactedAny = false;
  Object.keys(obj).forEach((key) => {
    // Check if this key should be redacted (case-insensitive)
    const shouldRedact = redactFields.some(
      (field) => field.toLowerCase() === key.toLowerCase(),
    );

    if (shouldRedact) {
      obj[key] = "XXXX";
      redactedAny = true;
    } else if (redactObjectFields(obj[key], redactFields)) {
      redactedAny = true;
    }
  });
  return redactedAny;
}

export function persistTape(record: TapeRecord): PersistedTapeRecord {
  return {
    request: {
      method: record.request.method,
      path: record.request.path,
      headers: record.request.headers,
      body: serialiseForTape(record.request),
    },
    response: {
      status: record.response.status,
      headers: record.response.headers,
      body: serialiseForTape(record.response),
    },
  };
}

export function reviveTape(persistedRecord: PersistedTapeRecord): TapeRecord {
  return {
    request: {
      method: persistedRecord.request.method,
      path: persistedRecord.request.path,
      headers: persistedRecord.request.headers,
      body: unserialiseBuffer(persistedRecord.request.body),
    },
    response: {
      status: persistedRecord.response.status,
      headers: persistedRecord.response.headers,
      body: unserialiseBuffer(persistedRecord.response.body),
    },
  };
}

function serialiseForTape(r: HttpRequest | HttpResponse): PersistedBuffer {
  const buffer = getHttpBodyDecoded(r);
  const contentEncoding = getHttpContentEncoding(r);
  const compressionAlgorithm =
    convertHttpContentEncodingToCompressionAlgorithm(contentEncoding);

  const utf8Representation = buffer.toString("utf8");
  try {
    // Can it be safely stored and recreated in YAML?
    const recreatedBuffer = Buffer.from(
      yaml.load(yaml.dump(utf8Representation)) as string,
      "utf8",
    );
    if (Buffer.compare(buffer, recreatedBuffer) === 0) {
      // Yes, we can store it in YAML.
      return {
        encoding: "utf8",
        data: utf8Representation,
        compression: compressionAlgorithm,
      };
    }
  } catch {
    // Fall through.
  }

  // No luck. Fall back to Base64, persisting the original buffer
  // since we might as well store it in its compressed state.
  return {
    encoding: "base64",
    data: r.body.toString("base64"),
  };
}

function unserialiseBuffer(persisted: PersistedBuffer): Buffer {
  let buffer;
  switch (persisted.encoding) {
    case "base64":
      buffer = Buffer.from(persisted.data, "base64");
      break;
    case "utf8":
      buffer = Buffer.from(persisted.data, "utf8");
      buffer = compressBuffer(persisted.compression || "none", buffer);
      break;
    default:
      throw new Error(`Unsupported encoding!`);
  }
  return buffer;
}
