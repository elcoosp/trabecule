(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.TrabeculeDemo = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  async function runSearchWasm(bytes) {
    const chunks = [];
    const decoder = new TextDecoder();
    let memory = null;
    let exitCode = 0;
    let exited = false;
    class Exit {
      constructor(code) {
        this.code = code;
      }
    }
    const wasi = {
      fd_write(fd, iovs, iovsLen, nwritten) {
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let i = 0; i < iovsLen; i++) {
          const ptr = view.getUint32(iovs + i * 8, true);
          const len = view.getUint32(iovs + i * 8 + 4, true);
          const part = new Uint8Array(memory.buffer, ptr, len);
          if (fd === 1) chunks.push(decoder.decode(part, { stream: true }));
          total += len;
        }
        view.setUint32(nwritten, total, true);
        return 0;
      },
      proc_exit(code) {
        exited = true;
        exitCode = code;
        throw new Exit(code);
      },
    };
    try {
      const { instance } = await WebAssembly.instantiate(bytes, {
        wasi_snapshot_preview1: wasi,
      });
      memory = instance.exports.memory;
      if (instance.exports.__wasm_call_ctors) instance.exports.__wasm_call_ctors();
      instance.exports._start();
    } catch (err) {
      if (!(err instanceof Exit)) throw err;
    }
    if (!exited) exitCode = 0;
    chunks.push(decoder.decode());
    const stdout = chunks.join("");
    const lines = stdout.split("\n").filter((line) => line.length > 0);
    let meta = null;
    const queries = [];
    for (const line of lines) {
      const obj = JSON.parse(line);
      if (Array.isArray(obj.hits)) queries.push(obj);
      else meta = obj;
    }
    return { exitCode, stdout, lines, meta, queries };
  }

  function decodeBase64(base64) {
    const binary = atob(base64.replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  return { runSearchWasm, decodeBase64 };
});
