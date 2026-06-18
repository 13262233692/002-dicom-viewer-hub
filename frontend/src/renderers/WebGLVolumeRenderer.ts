export class WebGLVolumeRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private maxProgram: WebGLProgram | null = null;
  private volumeTexture: WebGLTexture | null = null;
  private positionBuffer: WebGLBuffer | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private volumeSize = { x: 0, y: 0, z: 0 };
  private voxelSize = { x: 1, y: 1, z: 1 };
  private useInterpolation = true;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) {
      throw new Error('WebGL2 not supported');
    }
    this.gl = gl;
    this.init();
  }

  private init() {
    const gl = this.gl;

    const vertexShader = this.createShader(gl.VERTEX_SHADER, `#version 300 es
      in vec2 a_position;
      out vec2 v_texCoord;
      void main() {
        v_texCoord = a_position * 0.5 + 0.5;
        gl_Position = vec4(a_position, 0.0, 1.0);
      }
    `);

    const mprFragmentShader = this.createShader(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      precision highp sampler3D;

      in vec2 v_texCoord;
      out vec4 fragColor;

      uniform sampler3D u_volume;
      uniform vec3 u_volumeSize;
      uniform vec3 u_voxelSize;
      uniform int u_plane;
      uniform float u_slice;
      uniform float u_windowCenter;
      uniform float u_windowWidth;
      uniform float u_interpolation;

      float applyWindowLevel(float value) {
        float low = u_windowCenter - u_windowWidth * 0.5;
        float high = u_windowCenter + u_windowWidth * 0.5;
        float clamped = clamp(value, low, high);
        return (clamped - low) / u_windowWidth;
      }

      void main() {
        vec3 uvw;
        float z = clamp(u_slice, 0.0, 1.0);

        if (u_plane == 0) {
          uvw = vec3(v_texCoord.x, 1.0 - v_texCoord.y, z);
        } else if (u_plane == 1) {
          uvw = vec3(z, v_texCoord.x, 1.0 - v_texCoord.y);
        } else {
          uvw = vec3(v_texCoord.x, z, 1.0 - v_texCoord.y);
        }

        uvw = clamp(uvw, vec3(0.0001), vec3(0.9999));
        float value;

        if (u_interpolation < 0.5) {
          value = texture(u_volume, uvw).r;
        } else {
          vec3 voxel = uvw * u_volumeSize - 0.5;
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

          float v000 = texture(u_volume, clamp(c000, 0.0, 1.0)).r;
          float v100 = texture(u_volume, clamp(c100, 0.0, 1.0)).r;
          float v010 = texture(u_volume, clamp(c010, 0.0, 1.0)).r;
          float v110 = texture(u_volume, clamp(c110, 0.0, 1.0)).r;
          float v001 = texture(u_volume, clamp(c001, 0.0, 1.0)).r;
          float v101 = texture(u_volume, clamp(c101, 0.0, 1.0)).r;
          float v011 = texture(u_volume, clamp(c011, 0.0, 1.0)).r;
          float v111 = texture(u_volume, clamp(c111, 0.0, 1.0)).r;

          float v00 = mix(v000, v100, frac.x);
          float v10 = mix(v010, v110, frac.x);
          float v01 = mix(v001, v101, frac.x);
          float v11 = mix(v011, v111, frac.x);

          float v0 = mix(v00, v10, frac.y);
          float v1 = mix(v01, v11, frac.y);

          value = mix(v0, v1, frac.z);
        }

        float normalized = applyWindowLevel(value);
        vec3 color = vec3(normalized);

        float lineWidth = 0.004;
        if (u_plane == 0 && abs(uvw.z - 0.5) < lineWidth) {
          color = vec3(1.0, 0.3, 0.3);
        } else if (u_plane == 1 && abs(uvw.x - 0.5) < lineWidth) {
          color = vec3(0.3, 1.0, 0.3);
        } else if (u_plane == 2 && abs(uvw.y - 0.5) < lineWidth) {
          color = vec3(0.3, 0.5, 1.0);
        }

        fragColor = vec4(color, 1.0);
      }
    `);

    const maxFragmentShader = this.createShader(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      precision highp sampler3D;

      in vec2 v_texCoord;
      out vec4 fragColor;

      uniform sampler3D u_volume;
      uniform vec3 u_volumeSize;
      uniform float u_windowCenter;
      uniform float u_windowWidth;

      float applyWindowLevel(float value) {
        float low = u_windowCenter - u_windowWidth * 0.5;
        float high = u_windowCenter + u_windowWidth * 0.5;
        float clamped = clamp(value, low, high);
        return (clamped - low) / u_windowWidth;
      }

      void main() {
        vec2 uv = v_texCoord * 2.0 - 1.0;

        vec3 rayOrigin = vec3(0.0, 0.0, -1.5);
        vec3 rayDir = normalize(vec3(uv * 0.9, 1.0));

        vec3 axis = normalize(vec3(0.8, -0.3, 0.5));
        float angle = 0.52;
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
          fragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }

        float maxVal = 0.0;
        const int STEPS = 160;
        float stepSize = (tFar - tNear) / float(STEPS);

        for (int i = 0; i < STEPS; i++) {
          float t = tNear + float(i) * stepSize;
          vec3 pos = rayOrigin + rayDir * t;
          vec3 uvw = (pos * 0.5 + 0.5);
          uvw = clamp(uvw, vec3(0.001), vec3(0.999));
          float val = texture(u_volume, uvw).r;
          float norm = applyWindowLevel(val);
          maxVal = max(maxVal, norm);
        }

        vec3 color = vec3(maxVal);
        if (maxVal > 0.4) {
          color = vec3(maxVal * 1.2, maxVal * 1.1, maxVal * 0.95);
        }

        fragColor = vec4(color, 1.0);
      }
    `);

    this.program = this.createProgram(vertexShader, mprFragmentShader);
    this.maxProgram = this.createProgram(vertexShader, maxFragmentShader);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(this.program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);

    gl.clearColor(0, 0, 0, 1);
  }

  private createShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Failed to create shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compile error: ' + info);
    }
    return shader;
  }

  private createProgram(vs: WebGLShader, fs: WebGLShader): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram();
    if (!program) throw new Error('Failed to create program');
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      throw new Error('Program link error: ' + info);
    }
    return program;
  }

  setVolume(
    volumeData: Float32Array,
    sizeX: number,
    sizeY: number,
    sizeZ: number,
    voxelX: number,
    voxelY: number,
    voxelZ: number,
  ) {
    const gl = this.gl;
    this.volumeSize = { x: sizeX, y: sizeY, z: sizeZ };
    this.voxelSize = { x: voxelX, y: voxelY, z: voxelZ };

    if (this.volumeTexture) {
      gl.deleteTexture(this.volumeTexture);
    }

    this.volumeTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, this.volumeTexture);

    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.R32F,
      sizeX,
      sizeY,
      sizeZ,
      0,
      gl.RED,
      gl.FLOAT,
      volumeData,
    );

    gl.bindTexture(gl.TEXTURE_3D, null);
  }

  render(
    plane: number,
    slice: number,
    windowCenter: number,
    windowWidth: number,
    is3D: boolean = false,
  ) {
    const gl = this.gl;
    const program = is3D ? this.maxProgram : this.program;
    if (!program || !this.vao) return;

    const dpr = window.devicePixelRatio || 1;
    const width = this.canvas.clientWidth * dpr;
    const height = this.canvas.clientHeight * dpr;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);
    gl.bindVertexArray(this.vao);

    const volumeLoc = gl.getUniformLocation(program, 'u_volume');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, this.volumeTexture);
    gl.uniform1i(volumeLoc, 0);

    const volSizeLoc = gl.getUniformLocation(program, 'u_volumeSize');
    gl.uniform3f(
      volSizeLoc,
      this.volumeSize.x,
      this.volumeSize.y,
      this.volumeSize.z,
    );

    if (!is3D) {
      const voxelSizeLoc = gl.getUniformLocation(program, 'u_voxelSize');
      gl.uniform3f(voxelSizeLoc, this.voxelSize.x, this.voxelSize.y, this.voxelSize.z);

      const planeLoc = gl.getUniformLocation(program, 'u_plane');
      gl.uniform1i(planeLoc, plane);

      const sliceLoc = gl.getUniformLocation(program, 'u_slice');
      gl.uniform1f(sliceLoc, slice);

      const interpLoc = gl.getUniformLocation(program, 'u_interpolation');
      gl.uniform1f(interpLoc, this.useInterpolation ? 1.0 : 0.0);
    }

    const wcLoc = gl.getUniformLocation(program, 'u_windowCenter');
    gl.uniform1f(wcLoc, windowCenter);

    const wwLoc = gl.getUniformLocation(program, 'u_windowWidth');
    gl.uniform1f(wwLoc, windowWidth);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindVertexArray(null);
  }

  setInterpolation(enabled: boolean) {
    this.useInterpolation = enabled;
  }

  dispose() {
    const gl = this.gl;
    if (this.volumeTexture) gl.deleteTexture(this.volumeTexture);
    if (this.positionBuffer) gl.deleteBuffer(this.positionBuffer);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.program) gl.deleteProgram(this.program);
    if (this.maxProgram) gl.deleteProgram(this.maxProgram);
  }
}
