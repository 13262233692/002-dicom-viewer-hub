export const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_texCoord;
void main() {
  v_texCoord = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const MPR_FRAGMENT_SHADER = `
precision highp float;

varying vec2 v_texCoord;

uniform sampler3D u_volume;
uniform vec3 u_volumeSize;
uniform vec3 u_voxelSize;
uniform int u_plane;
uniform float u_slice;
uniform float u_windowCenter;
uniform float u_windowWidth;
uniform float u_interpolation;

vec3 getPlaneUVW(vec2 uv) {
  vec3 uvw;
  float z = clamp(u_slice, 0.0, 1.0);
  
  if (u_plane == 0) {
    uvw = vec3(uv.x, 1.0 - uv.y, z);
  } else if (u_plane == 1) {
    uvw = vec3(z, uv.x, 1.0 - uv.y);
  } else {
    uvw = vec3(uv.x, z, 1.0 - uv.y);
  }
  return uvw;
}

float applyWindowLevel(float value) {
  float low = u_windowCenter - u_windowWidth * 0.5;
  float high = u_windowCenter + u_windowWidth * 0.5;
  float clamped = clamp(value, low, high);
  return (clamped - low) / u_windowWidth;
}

float sampleVolume(vec3 uvw) {
  vec3 texCoord = clamp(uvw, 0.0001, 0.9999);
  
  if (u_interpolation < 0.5) {
    return texture3D(u_volume, texCoord).r;
  }
  
  vec3 voxel = texCoord * u_volumeSize - 0.5;
  vec3 base = floor(voxel);
  vec3 frac = voxel - base;
  
  vec3 c000 = (base + vec3(0.0, 0.0, 0.0) + 0.5) / u_volumeSize;
  vec3 c100 = (base + vec3(1.0, 0.0, 0.0) + 0.5) / u_volumeSize;
  vec3 c010 = (base + vec3(0.0, 1.0, 0.0) + 0.5) / u_volumeSize;
  vec3 c110 = (base + vec3(1.0, 1.0, 0.0) + 0.5) / u_volumeSize;
  vec3 c001 = (base + vec3(0.0, 0.0, 1.0) + 0.5) / u_volumeSize;
  vec3 c101 = (base + vec3(1.0, 0.0, 1.0) + 0.5) / u_volumeSize;
  vec3 c011 = (base + vec3(0.0, 1.0, 1.0) + 0.5) / u_volumeSize;
  vec3 c111 = (base + vec3(1.0, 1.0, 1.0) + 0.5) / u_volumeSize;
  
  float v000 = texture3D(u_volume, clamp(c000, 0.0, 1.0)).r;
  float v100 = texture3D(u_volume, clamp(c100, 0.0, 1.0)).r;
  float v010 = texture3D(u_volume, clamp(c010, 0.0, 1.0)).r;
  float v110 = texture3D(u_volume, clamp(c110, 0.0, 1.0)).r;
  float v001 = texture3D(u_volume, clamp(c001, 0.0, 1.0)).r;
  float v101 = texture3D(u_volume, clamp(c101, 0.0, 1.0)).r;
  float v011 = texture3D(u_volume, clamp(c011, 0.0, 1.0)).r;
  float v111 = texture3D(u_volume, clamp(c111, 0.0, 1.0)).r;
  
  float v00 = mix(v000, v100, frac.x);
  float v10 = mix(v010, v110, frac.x);
  float v01 = mix(v001, v101, frac.x);
  float v11 = mix(v011, v111, frac.x);
  
  float v0 = mix(v00, v10, frac.y);
  float v1 = mix(v01, v11, frac.y);
  
  return mix(v0, v1, frac.z);
}

void main() {
  vec3 uvw = getPlaneUVW(v_texCoord);
  float value = sampleVolume(uvw);
  float normalized = applyWindowLevel(value);
  vec3 color = vec3(normalized);
  
  float planeWidth = 0.003;
  vec2 dist = abs(v_texCoord - vec2(0.5));
  
  if (u_plane == 0) {
    if (abs(uvw.z - 0.5) < planeWidth * 2.0) {
      color.r = 1.0;
      color.g = 0.3;
      color.b = 0.3;
    }
  } else if (u_plane == 1) {
    if (abs(uvw.x - 0.5) < planeWidth * 2.0) {
      color.r = 0.3;
      color.g = 1.0;
      color.b = 0.3;
    }
  } else {
    if (abs(uvw.y - 0.5) < planeWidth * 2.0) {
      color.r = 0.3;
      color.g = 0.3;
      color.b = 1.0;
    }
  }
  
  gl_FragColor = vec4(color, 1.0);
}
`;

export const MAX_FRAGMENT_SHADER = `
precision highp float;

varying vec2 v_texCoord;

uniform sampler3D u_volume;
uniform vec3 u_volumeSize;
uniform float u_windowCenter;
uniform float u_windowWidth;

vec2 rotate2D(vec2 v, float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c) * v;
}

float applyWindowLevel(float value) {
  float low = u_windowCenter - u_windowWidth * 0.5;
  float high = u_windowCenter + u_windowWidth * 0.5;
  float clamped = clamp(value, low, high);
  return (clamped - low) / u_windowWidth;
}

void main() {
  vec2 uv = v_texCoord * 2.0 - 1.0;
  
  vec3 rayOrigin = vec3(0.0, 0.0, -1.5);
  vec3 rayDir = normalize(vec3(uv * 0.8, 1.0));
  
  vec3 axis = normalize(vec3(1.0, -0.3, 0.5));
  float angle = 0.5236;
  float s = sin(angle * 0.5);
  float c = cos(angle * 0.5);
  vec4 q = vec4(axis * s, c);
  
  mat3 rot = mat3(
    1.0 - 2.0 * (q.y * q.y + q.z * q.z), 2.0 * (q.x * q.y - q.z * q.w), 2.0 * (q.x * q.z + q.y * q.w),
    2.0 * (q.x * q.y + q.z * q.w), 1.0 - 2.0 * (q.x * q.x + q.z * q.z), 2.0 * (q.y * q.z - q.x * q.w),
    2.0 * (q.x * q.z - q.y * q.w), 2.0 * (q.y * q.z + q.x * q.w), 1.0 - 2.0 * (q.x * q.x + q.y * q.y)
  );
  
  rayOrigin = rot * rayOrigin;
  rayDir = rot * rayDir;
  
  vec3 boxMin = vec3(-1.0);
  vec3 boxMax = vec3(1.0);
  
  vec3 invDir = 1.0 / rayDir;
  vec3 tMin = (boxMin - rayOrigin) * invDir;
  vec3 tMax = (boxMax - rayOrigin) * invDir;
  vec3 t1 = min(tMin, tMax);
  vec3 t2 = max(tMin, tMax);
  float tNear = max(max(t1.x, t1.y), t1.z);
  float tFar = min(min(t2.x, t2.y), t2.z);
  
  if (tNear >= tFar) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  
  float maxVal = 0.0;
  const int STEPS = 256;
  float stepSize = (tFar - tNear) / float(STEPS);
  
  for (int i = 0; i < STEPS; i++) {
    float t = tNear + float(i) * stepSize;
    vec3 pos = rayOrigin + rayDir * t;
    vec3 uvw = (pos * 0.5 + 0.5);
    uvw = clamp(uvw, 0.001, 0.999);
    float val = texture3D(u_volume, uvw).r;
    float norm = applyWindowLevel(val);
    maxVal = max(maxVal, norm);
  }
  
  vec3 color = vec3(maxVal);
  if (maxVal > 0.3) {
    color = vec3(maxVal * 1.2, maxVal * 1.1, maxVal);
  }
  
  gl_FragColor = vec4(color, 1.0);
}
`;
