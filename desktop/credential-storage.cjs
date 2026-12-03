// Keep Chromium away from Secret Service and KWallet, even with legacy launch
// flags. AROAC never uses Chromium's basic storage for credentials.
function configureCredentialStorage(app, platform = process.platform) {
  if (platform !== "linux") return;
  app.commandLine.removeSwitch("password-store");
  app.commandLine.appendSwitch("password-store", "basic");
}

function createCredentialStorage(storage, platform = process.platform) {
  let failure = null;
  function status() {
    let backend = platform,
      available = false;
    try {
      backend =
        platform === "linux"
          ? storage.getSelectedStorageBackend?.() || "unknown"
          : platform;
      available = storage.isEncryptionAvailable() && backend !== "basic_text";
    } catch {
      /* OS vault can disappear or deny access. */
    }
    const help =
      platform === "linux"
        ? "Unlock your desktop keyring or wallet. If none is installed, install and enable a Secret Service provider (such as GNOME Keyring) or KDE Wallet, then fully quit and reopen AROAC."
        : platform === "darwin"
          ? "Unlock your login Keychain and allow AROAC access, then retry."
          : "Sign in to your original Windows account and retry. Windows account protection must be available.";
    return {
      backend,
      available,
      failure,
      message: !available
        ? `OS-protected credential storage is unavailable (${backend}). ${help} Plaintext relay storage is never used.`
        : failure
          ? `The OS credential vault could not ${failure === "decrypt" ? "unlock saved AROAC data" : "protect AROAC data"}. ${help} Saved data has not been replaced. If this persists, the original OS account/key or an intact backup may be required.`
          : `OS credential backend: ${backend}. Access is verified when saving or unlocking data.`,
    };
  }
  function perform(operation, value) {
    if (!status().available) throw Error(status().message);
    try {
      const result = storage[operation + "String"](value);
      failure = null;
      return result;
    } catch {
      failure = operation;
      throw Error(status().message);
    }
  }
  return {
    status,
    available: () => status().available,
    encryptString: (value) => perform("encrypt", value),
    decryptString: (value) => perform("decrypt", value),
  };
}
module.exports = { configureCredentialStorage, createCredentialStorage };
