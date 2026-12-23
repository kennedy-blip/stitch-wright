import fragmentSource from './underlay.frag.glsl?raw';
import vertexSource from './underlay.vert.glsl?raw';

const UNIFORMS = ['u_resolution', 'u_time', 'u_intensity', 'u_base', 'u_yarn', 'u_glow'];

function compile(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'compile');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link');
  return program;
}

function webglPainter(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = compile(gl);
  const at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
  gl.bindVertexArray(gl.createVertexArray());
  return ({ time, intensity, colors }) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);
    gl.uniform2f(at.u_resolution, canvas.width, canvas.height);
    gl.uniform1f(at.u_time, time);
    gl.uniform1f(at.u_intensity, intensity);
    gl.uniform3fv(at.u_base, colors.base);
    gl.uniform3fv(at.u_yarn, colors.yarn);
    gl.uniform3fv(at.u_glow, colors.glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

function flatPainter(canvas) {
  const ctx = canvas.getContext('2d');
  const css = (color, alpha = 1) => `rgba(${color.map((part) => Math.round(part * 255)).join(',')},${alpha})`;
  return ({ time, intensity, colors }) => {
    if (!ctx) return;
    ctx.fillStyle = css(colors.base);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let x = 0, rib = 0; x < canvas.width; x += 17, rib += 1) {
      const beat = 0.5 + 0.5 * Math.sin(x * 0.011 + time * 0.17) * Math.sin(x * 0.0117 - time * 0.11);
      ctx.fillStyle = css(colors.yarn, (rib % 4 < 2 ? 0.22 : 0.08) * beat * intensity);
      ctx.fillRect(x, 0, 11, canvas.height);
    }
  };
}

export function createUnderlay(host, { onMode = () => {} } = {}) {
  let settings = { intensity: 0.5, fps: 30, pace: 1, still: false, colors: { base: [0, 0, 0], yarn: [1, 1, 1], glow: [0, 0, 0] } };
  let canvas;
  let paint;
  let frame = 0;
  let last = -Infinity;

  function mount(allowGl) {
    canvas?.remove();
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.append(canvas);
    paint = null;
    if (allowGl) {
      try {
        paint = webglPainter(canvas);
      } catch {
        mount(false);
        return;
      }
      canvas.addEventListener('webglcontextlost', () => mount(false), { once: true });
    }
    onMode(paint ? 'webgl2' : 'canvas2d');
    paint ??= flatPainter(canvas);
    resize();
  }

  function draw(now) {
    paint({ ...settings, time: settings.still ? 12 : (now / 1000) * settings.pace });
  }

  function resize() {
    const scale = Math.min(1, 1600 / Math.max(host.clientWidth, host.clientHeight, 1));
    canvas.width = Math.max(1, Math.round(host.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(host.clientHeight * scale));
    draw(last > 0 ? last : 0);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (document.hidden || now - last < 1000 / settings.fps - 2) return;
    last = now;
    draw(now);
  }

  const observer = new ResizeObserver(() => resize());
  mount(true);
  observer.observe(host);
  return {
    configure(next) {
      settings = { ...settings, ...next };
      cancelAnimationFrame(frame);
      draw(Math.max(0, last));
      if (!settings.still && settings.intensity > 0) frame = requestAnimationFrame(tick);
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.remove();
    }
  };
}
