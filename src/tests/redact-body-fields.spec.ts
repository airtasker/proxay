import axios from "axios";
import { PROXAY_HOST } from "./config";
import { setupServers } from "./setup";
import { JSON_IDENTITY_PATH } from "./testserver";

describe("Redacting body fields", () => {
  setupServers({
    mode: "replay",
    tapeDirName: "redact-body-fields",
    redactBodyFields: ["secret"],
  });

  it("replays a redacted response in full", async () => {
    const requestBody = { secret: "a-long-upstream-secret", kept: "visible" };

    await axios.post(`${PROXAY_HOST}/__proxay/tape`, {
      tape: "redacted",
      mode: "record",
    });
    const recorded = await axios.post(
      `${PROXAY_HOST}${JSON_IDENTITY_PATH}`,
      requestBody,
    );
    expect(recorded.data.secret).toBe("a-long-upstream-secret");

    await axios.post(`${PROXAY_HOST}/__proxay/tape`, {
      tape: "redacted",
      mode: "replay",
    });
    const replayed = await axios.post(
      `${PROXAY_HOST}${JSON_IDENTITY_PATH}`,
      requestBody,
      { timeout: 2000 },
    );
    expect(replayed.data).toEqual({ ...recorded.data, secret: "XXXX" });
  });
});
