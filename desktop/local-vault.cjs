const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, createCipheriv, createDecipheriv } = require("node:crypto");

const format = Buffer.from("AROAC1\0");

// Linux protection is scoped to the OS user, not to processes running as that user.
function createLocalVault(directory) {
  const file = path.join(directory, "credential-key.v1");
  let failure = null;
  function key(create) {
    function readKey() {
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      try {
        const info = fs.fstatSync(fd);
        if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077) || info.size !== 32)
          throw Error("Invalid local credential key");
        const bytes = fs.readFileSync(fd);
        if (bytes.length !== 32) throw Error("Invalid local credential key");
        return bytes;
      } finally {
        fs.closeSync(fd);
      }
    }
    try {
      return readKey();
    } catch (error) {
      if (!create || error.code !== "ENOENT") throw error;
    }
    const temporary = `${file}.${randomBytes(12).toString("hex")}.tmp`;
    fs.writeFileSync(temporary, randomBytes(32), { mode: 0o600, flag: "wx" });
    try {
      try {
        fs.linkSync(temporary, file);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    } finally {
      fs.unlinkSync(temporary);
    }
    return readKey();
  }
  function available() {
    try {
      const info = fs.lstatSync(directory);
      if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o022)) return false;
      try {
        key(false);
      } catch (error) {
        if (error.code !== "ENOENT") return false;
        fs.accessSync(directory, fs.constants.W_OK);
      }
      return true;
    } catch {
      return false;
    }
  }
  function status() {
    const ready = available();
    return {
      backend: "aroac_local",
      available: ready,
      failure,
      message: failure === "legacy"
        ? "This data was protected by a previous OS keyring. AROAC did not open or replace it. Keep the original files and keyring for recovery."
        : !ready || failure
          ? "AROAC could not access its local credential vault. Check your app profile permissions and keep the original key and encrypted files for recovery."
          : "AROAC encrypts credentials with a key restricted to your Linux user. No desktop keyring is used. This does not protect against apps running as you.",
    };
  }
  function perform(operation, value) {
    try {
      if (!available()) throw Error();
      if (operation === "encrypt") {
        const nonce = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key(true), nonce);
        cipher.setAAD(format);
        const contents = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
        failure = null;
        return Buffer.concat([format, nonce, cipher.getAuthTag(), contents]);
      }
      if (!Buffer.isBuffer(value) || !value.subarray(0, format.length).equals(format)) {
        failure = "legacy";
        throw Error();
      }
      const body = value.subarray(format.length);
      if (body.length < 28) throw Error();
      const decipher = createDecipheriv("aes-256-gcm", key(false), body.subarray(0, 12));
      decipher.setAAD(format);
      decipher.setAuthTag(body.subarray(12, 28));
      const contents = Buffer.concat([decipher.update(body.subarray(28)), decipher.final()]);
      failure = null;
      return contents.toString("utf8");
    } catch {
      if (operation !== "decrypt" || failure !== "legacy") failure = operation;
      throw Error(status().message);
    }
  }
  return {
    available,
    status,
    encryptString: (value) => perform("encrypt", value),
    decryptString: (value) => perform("decrypt", value),
  };
}
module.exports = { createLocalVault };
