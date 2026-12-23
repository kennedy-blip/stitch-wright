#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform vec3 u_base;
uniform vec3 u_yarn;
uniform vec3 u_glow;

const float RIB_WIDTH = 34.0;
const float STITCH_HEIGHT = 26.0;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 blend = fract(p);
  blend = blend * blend * (3.0 - 2.0 * blend);
  float a = hash21(cell);
  float b = hash21(cell + vec2(1.0, 0.0));
  float c = hash21(cell + vec2(0.0, 1.0));
  float d = hash21(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
}

float drift(vec2 p) {
  float sum = 0.0;
  float gain = 0.5;
  for (int octave = 0; octave < 4; octave++) {
    sum += gain * valueNoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    gain *= 0.5;
  }
  return sum;
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float along = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * along);
}

float knitStitch(vec2 cell) {
  vec2 p = vec2(abs(cell.x - 0.5), cell.y);
  float leg = segment(p, vec2(0.05, 0.02), vec2(0.42, 0.92));
  return 1.0 - smoothstep(0.10, 0.20, leg);
}

float purlBump(vec2 cell) {
  vec2 p = cell - vec2(0.5, 0.5);
  p.y += p.x * p.x * 0.7;
  float bump = length(p * vec2(0.9, 2.3));
  return 1.0 - smoothstep(0.22, 0.42, bump);
}

vec3 ribField(vec2 frag, float time) {
  float sway = drift(frag * 0.0016 + vec2(time * 0.02, -time * 0.013));
  vec2 warped = frag;
  warped.x += (sway - 0.5) * 64.0;
  warped.y += sin(frag.x * 0.004 + time * 0.09) * 14.0;

  vec2 grid = warped / vec2(RIB_WIDTH, STITCH_HEIGHT);
  vec2 cell = fract(grid);
  float column = mod(floor(grid.x), 4.0);
  float isKnit = step(column, 1.5);
  float fabric = mix(purlBump(cell) * 0.55, knitStitch(cell), isKnit);

  float waveA = sin(warped.x * 0.011 + time * 0.17);
  float waveB = sin(warped.x * 0.0117 - warped.y * 0.0031 - time * 0.11);
  float beat = 0.5 + 0.5 * waveA * waveB;

  float gutter = smoothstep(0.0, 0.18, cell.x) * smoothstep(1.0, 0.82, cell.x);
  float relief = fabric * mix(0.55, 1.0, gutter);
  return vec3(relief, beat, sway);
}

void main() {
  vec2 frag = v_uv * u_resolution;
  vec3 field = ribField(frag, u_time);
  vec2 centred = v_uv - vec2(0.5);
  float vignette = 1.0 - smoothstep(0.25, 0.95, length(centred) * 1.25);

  vec3 color = u_base;
  color = mix(color, u_yarn, field.x * (0.12 + 0.30 * field.y) * u_intensity);
  color += u_glow * pow(field.y, 3.0) * field.z * 0.32 * u_intensity;
  color = mix(color, color * (0.72 + 0.28 * vignette), u_intensity);

  float dither = (hash21(frag + fract(u_time)) - 0.5) / 255.0;
  fragColor = vec4(color + dither, 1.0);
}
