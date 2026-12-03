/* Browser port of apps/image_classifier_app.py + agent/tools.py classify_sem_image.
   The weights are the fp16 ONNX export of sem_classifier_final.pth (U-Net + ResNet50, scSE).
   Class 0 is ductile, class 1 is brittle. Brittleness is the rest of the pixels. */
(function () {
  const MEAN = [0.485, 0.456, 0.406];
  const STD = [0.229, 0.224, 0.225];
  let sessionPromise = null;

  function baseDir() {
    return location.pathname.indexOf("/case/") !== -1 ? "../sem/" : "";
  }

  function configureOrt() {
    if (!window.ort) throw new Error("The ONNX runtime did not load.");
    ort.env.wasm.wasmPaths = baseDir() + "ort/";
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
  }

  function loadSession(onStatus) {
    if (sessionPromise) return sessionPromise;
    sessionPromise = (async () => {
      configureOrt();
      if (onStatus) onStatus("Loading SEM classifier model…");
      const response = await fetch(baseDir() + "model/sem_unet.onnx");
      if (!response.ok) throw new Error("The U-Net file did not download (" + response.status + ").");
      const total = Number(response.headers.get("content-length")) || 0;
      const reader = response.body && response.body.getReader();
      let bytes;
      if (reader) {
        const chunks = [];
        let got = 0;
        while (true) {
          const step = await reader.read();
          if (step.done) break;
          chunks.push(step.value);
          got += step.value.length;
          if (onStatus && total) {
            onStatus("Loading SEM classifier model… " + Math.round((got / total) * 100) + "%");
          }
        }
        bytes = new Uint8Array(got);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
      } else {
        bytes = new Uint8Array(await response.arrayBuffer());
      }
      if (onStatus) onStatus("Analysing fracture surface…");
      return ort.InferenceSession.create(bytes, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
    })();
    sessionPromise.catch(() => {
      sessionPromise = null;
    });
    return sessionPromise;
  }

  function rgbToGray(r, g, b) {
    if (r === g && g === b) return r;
    return (r * 4899 + g * 9617 + b * 1868 + 8192) >> 14;
  }

  function resizeGray(src, sw, sh, dw, dh) {
    const dst = new Uint8Array(dw * dh);
    const scaleX = sw / dw;
    const scaleY = sh / dh;
    for (let y = 0; y < dh; y++) {
      let fy = (y + 0.5) * scaleY - 0.5;
      if (fy < 0) fy = 0;
      if (fy > sh - 1) fy = sh - 1;
      const y0 = Math.floor(fy);
      const y1 = Math.min(y0 + 1, sh - 1);
      const wy = fy - y0;
      for (let x = 0; x < dw; x++) {
        let fx = (x + 0.5) * scaleX - 0.5;
        if (fx < 0) fx = 0;
        if (fx > sw - 1) fx = sw - 1;
        const x0 = Math.floor(fx);
        const x1 = Math.min(x0 + 1, sw - 1);
        const wx = fx - x0;
        const p00 = src[y0 * sw + x0];
        const p01 = src[y0 * sw + x1];
        const p10 = src[y1 * sw + x0];
        const p11 = src[y1 * sw + x1];
        const value =
          p00 * (1 - wx) * (1 - wy) +
          p01 * wx * (1 - wy) +
          p10 * (1 - wx) * wy +
          p11 * wx * wy;
        dst[y * dw + x] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
    return dst;
  }

  function grayToPreview(gray, width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(width, height);
    for (let i = 0; i < gray.length; i++) {
      const v = gray[i];
      image.data[i * 4] = v;
      image.data[i * 4 + 1] = v;
      image.data[i * 4 + 2] = v;
      image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.86);
  }

  function rgbaPreview(rgba, width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(width, height);
    image.data.set(rgba);
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.86);
  }

  async function decodeFile(file) {
    const name = (file.name || "").toLowerCase();
    if (name.endsWith(".tif") || name.endsWith(".tiff")) {
      if (!window.UTIF) throw new Error("TIFF decoder did not load.");
      const buffer = await file.arrayBuffer();
      const pages = UTIF.decode(buffer);
      if (!pages.length) throw new Error("Could not decode image.");
      UTIF.decodeImage(buffer, pages[0]);
      const rgba = UTIF.toRGBA8(pages[0]);
      const width = pages[0].width;
      const height = pages[0].height;
      const gray = new Uint8Array(width * height);
      for (let i = 0; i < gray.length; i++) {
        gray[i] = rgbToGray(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
      }
      return { gray, width, height, previewUrl: rgbaPreview(rgba, width, height) };
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch (err) {
      throw new Error("Could not decode image.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const gray = new Uint8Array(bitmap.width * bitmap.height);
    for (let i = 0; i < gray.length; i++) {
      gray[i] = rgbToGray(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    }
    bitmap.close();
    return {
      gray,
      width: canvas.width,
      height: canvas.height,
      previewUrl: canvas.toDataURL("image/jpeg", 0.86),
    };
  }

  function tensorFromGray(gray, width, height) {
    const resized = resizeGray(gray, width, height, 512, 512);
    const data = new Float32Array(3 * 512 * 512);
    const plane = 512 * 512;
    for (let i = 0; i < plane; i++) {
      const value = resized[i] / 255;
      data[i] = (value - MEAN[0]) / STD[0];
      data[plane + i] = (value - MEAN[1]) / STD[1];
      data[2 * plane + i] = (value - MEAN[2]) / STD[2];
    }
    return { data, resized };
  }

  function normalizeResize(gray, width, height) {
    let min = 255;
    let max = 0;
    for (let i = 0; i < gray.length; i++) {
      if (gray[i] < min) min = gray[i];
      if (gray[i] > max) max = gray[i];
    }
    const span = max - min || 1;
    const norm = new Uint8Array(gray.length);
    for (let i = 0; i < gray.length; i++) {
      norm[i] = Math.round(((gray[i] - min) * 255) / span);
    }
    return resizeGray(norm, width, height, 512, 512);
  }

  function paintGray(gray512) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(512, 512);
    for (let i = 0; i < gray512.length; i++) {
      const v = gray512[i];
      image.data[i * 4] = v;
      image.data[i * 4 + 1] = v;
      image.data[i * 4 + 2] = v;
      image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL("image/png");
  }

  function paintOverlay(base, seg) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(512, 512);
    for (let i = 0; i < seg.length; i++) {
      const g = base[i];
      const color = seg[i] === 0 ? [0, 200, 100] : [220, 50, 50];
      image.data[i * 4] = Math.max(0, Math.min(255, Math.round(g * 0.55 + color[0] * 0.45)));
      image.data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(g * 0.55 + color[1] * 0.45)));
      image.data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(g * 0.55 + color[2] * 0.45)));
      image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL("image/png");
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  async function classifyDecoded(decoded, filename, onStatus) {
    const session = await loadSession(onStatus);
    if (onStatus) onStatus("Analysing fracture surface…");
    const prepared = tensorFromGray(decoded.gray, decoded.width, decoded.height);
    const output = await session.run({
      input: new ort.Tensor("float32", prepared.data, [1, 3, 512, 512]),
    });
    const logits = output.logits || output[session.outputNames[0]];
    const plane = 512 * 512;
    const left = logits.data;
    let ductileCount = 0;
    const seg = new Uint8Array(plane);
    for (let i = 0; i < plane; i++) {
      if (left[plane + i] > left[i]) seg[i] = 1;
      else ductileCount += 1;
    }
    const ductile = round2((ductileCount / plane) * 100);
    const brittle = round2(100 - ductile);
    const label = ductile >= brittle ? "Ductile (Dimples)" : "Brittle (Cleavages)";
    const base = normalizeResize(decoded.gray, decoded.width, decoded.height);
    return {
      ok: true,
      label,
      ductile_pct: ductile,
      brittle_pct: brittle,
      confidence_pct: round2(Math.max(ductile, brittle)),
      file: filename,
      model: "sem_classifier_final.pth",
      architecture: "U-Net + ResNet50",
      device: "onnxruntime-web",
      width: decoded.width,
      height: decoded.height,
      image_size: [decoded.width, decoded.height],
      previewUrl: decoded.previewUrl,
      originalUrl: paintGray(base),
      overlayUrl: paintOverlay(base, seg),
    };
  }

  async function classifyFile(file, onStatus) {
    const decoded = await decodeFile(file);
    return classifyDecoded(decoded, file.name, onStatus);
  }

  async function previewFile(file) {
    const decoded = await decodeFile(file);
    return decoded.previewUrl || grayToPreview(decoded.gray, decoded.width, decoded.height);
  }

  window.SEM = { classifyFile, previewFile, decodeFile, loadSession };
})();
