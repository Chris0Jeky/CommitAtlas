import type { StoryIsland } from "@commit-atlas/svg/story";
import { STORY_RAMP } from "@/lib/story/ramp";

/**
 * Draws a story island as a lit relief rising out of the sea, with WebGL 2 and nothing else.
 *
 * One texture holds, for every place on the chart, the moment it became land. Height is simply how
 * long ago that was, so moving the clock forward lifts the whole island and brings a new strip of
 * shore above the water. Light and shade are baked once, because the shape of land already standing
 * never changes.
 */
export interface ReliefCamera {
  /** Radians around the summit; 0 looks north from the south. */
  readonly turn: number;
  /** Radians above the horizon; PI / 2 looks straight down. */
  readonly tilt: number;
  readonly distance: number;
  /** Where the camera looks, in chart units. */
  readonly x: number;
  readonly y: number;
}

export interface ReliefView {
  readonly ring: number;
  readonly camera: ReliefCamera;
  /** Seconds, for the water only. */
  readonly clock: number;
  /** Where the scene is centred, as fractions of the canvas from the top and from the left. */
  readonly lift?: number;
  readonly aside?: number;
}

export interface Relief {
  resize(width: number, height: number, ratio: number): void;
  draw(view: ReliefView): void;
  /** Canvas position (CSS pixels) of a chart point standing on the land or sea of the last drawn view. */
  project(x: number, y: number, raise?: number): { readonly left: number; readonly top: number; readonly hidden: boolean };
  dispose(): void;
}

export const RELIEF_HEIGHT = 0.42;
const FIELD_OF_VIEW = 0.6;
const LIGHT = [-0.78, -0.3, 0.6] as const;

const tone = (index: number) => `vec3(${STORY_RAMP[index]!.map((value) => value.toFixed(3)).join(",")})`;
const HEADER = "#version 300 es\nprecision highp float;\n";
const SHARED = `uniform sampler2D F;uniform float now,rings,clock;
const float H=${RELIEF_HEIGHT.toFixed(3)};
vec2 chart(vec2 w){return vec2(w.x,-w.y)*.5+.5;}`;

const LAND_VERTEX = `${HEADER}${SHARED}
layout(location=0) in vec2 p;uniform mat4 M;out vec2 w;
void main(){float t=texture(F,chart(p)).r;w=p;gl_Position=M*vec4(p,max((now-t)*H,-.03),1.);}`;

const LAND_FRAGMENT = `${HEADER}${SHARED}
in vec2 w;uniform float texel,index;out vec4 o;
vec3 ramp(float a){
  const vec3 c0=${tone(0)},c1=${tone(1)},c2=${tone(2)},c3=${tone(3)},c4=${tone(4)},c5=${tone(5)};
  a=clamp(a,0.,1.)*5.;
  return a<1.?mix(c0,c1,a):a<2.?mix(c1,c2,a-1.):a<3.?mix(c2,c3,a-2.):a<4.?mix(c3,c4,a-3.):mix(c4,c5,a-4.);
}
void main(){
  vec2 uv=chart(w);vec4 f=texture(F,uv);float t=f.r,h=(now-t)*H;
  if(h<0.)discard;
  float dx=(texture(F,uv+vec2(texel,0)).r-texture(F,uv-vec2(texel,0)).r)*H/(4.*texel);
  float dy=(texture(F,uv+vec2(0,texel)).r-texture(F,uv-vec2(0,texel)).r)*H/(4.*texel);
  vec3 n=normalize(vec3(dx,-dy,1.));
  vec3 l=normalize(vec3(${LIGHT.join(",")}));
  float lit=max(dot(n,l),0.)*f.g;
  float steep=1.-n.z;
  vec3 ground=ramp(1.-t);
  ground=mix(ground,ground*vec3(.72,.62,.66),smoothstep(.3,.75,steep));
  ground*=1.+.10*smoothstep(.25,.7,steep)*sin(t*rings*6.2832/3.);
  vec3 c=ground*(lit*vec3(1.30,1.13,.92)+(.5+.5*n.z)*f.b*vec3(.24,.30,.38)+max(dot(n,normalize(vec3(.8,-.2,.35))),0.)*vec3(.07,.13,.17));
  float r=t*rings,fw=fwidth(r);
  float line=(1.-smoothstep(.5,1.3,abs(fract(r-.5)-.5)/fw))*smoothstep(1.,.3,fw);
  float k=r/index,fk=fwidth(k);
  float heavy=(1.-smoothstep(.8,1.8,abs(fract(k-.5)-.5)/fk))*smoothstep(1.,.35,fk);
  c*=1.-.26*line-.40*heavy;
  float fresh=smoothstep(1.8/rings,0.,now-t);
  c+=fresh*vec3(.62,.80,.30)*.42*smoothstep(.0,.22,now);
  o=vec4(pow(c,vec3(.94)),1.);
}`;

const SEA_VERTEX = `${HEADER}layout(location=0) in vec2 p;uniform mat4 M;out vec2 w;void main(){w=p*7.;gl_Position=M*vec4(w,0.,1.);}`;
const SEA_FRAGMENT = `${HEADER}${SHARED}
in vec2 w;uniform vec3 night;out vec4 o;
void main(){
  vec2 uv=chart(w),e=clamp(uv,.002,.998);vec4 f=texture(F,e);
  float d=f.r+length(uv-e)*1.8-now;
  vec3 c=mix(vec3(.045,.190,.210),vec3(.022,.040,.058),smoothstep(0.,.46,d));
  float k=d*24.-clock*.10,fk=fwidth(d*24.);
  float wave=(1.-smoothstep(.35,1.35,abs(fract(k-.5)-.5)/fk))*exp(-d*6.5)*smoothstep(.9,.25,fk);
  c+=wave*vec3(.30,.78,.70)*.36;
  c+=vec3(.55,.95,.70)*exp(-max(d,0.)*95.)*.34;
  c*=mix(.5,1.,mix(1.,f.g,exp(-max(d,0.)*5.)));
  vec2 g=w*2.5,fg=fwidth(g),a=abs(fract(g-.5)-.5)/fg;
  c+=(1.-smoothstep(.3,1.3,min(a.x,a.y)))*.020*vec3(.6,.9,1.);
  o=vec4(mix(c,night,smoothstep(1.1,4.2,length(w))),1.);
}`;

const NIGHT = [0.018, 0.024, 0.032] as const;

/** Prepare the relief without holding the main thread; resolves null when WebGL 2 is not available. */
export async function createRelief(
  canvas: HTMLCanvasElement, island: StoryIsland,
  options: { readonly size?: number; readonly signal?: AbortSignal; readonly keep?: boolean } = {},
): Promise<Relief | null> {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: options.keep ?? false, powerPreference: "low-power" });
  if (!gl) return null;
  // A page that is gone gives its context back at once. One still in the page may be opened again on this canvas.
  const quit = (always: boolean) => { if (always || !canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext(); return null; };
  const linear = gl.getExtension("OES_texture_float_linear") !== null;
  const size = options.size ?? 560;
  const born = new Float32Array(size * size);
  const rest = () => new Promise<void>((done) => { setTimeout(done, 0); });
  for (let row = 0; row < size; row += 24) {
    island.fillField(born, size, row, row + 24);
    await rest();
    if (options.signal?.aborted) return quit(false);
  }
  for (let index = 0; index < born.length; index += 1) born[index]! /= island.rings;
  for (let pass = 0; pass < 4; pass += 1) soften(born, size);
  await rest();
  const light = await shade(born, size, rest);
  if (options.signal?.aborted) return quit(false);
  const around = blur(blur(born, size, 7), size, 7);
  const texels = new Float32Array(size * size * 4);
  for (let index = 0; index < born.length; index += 1) {
    texels[index * 4] = born[index]!;
    texels[index * 4 + 1] = light[index]!;
    // Hollows see less sky: land older than its surroundings is open, younger is enclosed.
    texels[index * 4 + 2] = born[index]! < 1 ? Math.min(1, Math.max(0.25, 1 - (born[index]! - around[index]!) * 4.5)) : 1;
  }
  const land = program(gl, LAND_VERTEX, LAND_FRAGMENT);
  const sea = program(gl, SEA_VERTEX, SEA_FRAGMENT);
  if (!land || !sea) return quit(true);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // Half floats filter everywhere; full floats only with the extension.
  gl.texImage2D(gl.TEXTURE_2D, 0, linear ? gl.RGBA32F : gl.RGBA16F, size, size, 0, gl.RGBA, gl.FLOAT, texels);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);

  // One point per texel, so that a wall is carried by several rows of points and its edge stays clean.
  const grid = size;
  const vertices = new Float32Array(grid * grid * 2);
  for (let row = 0; row < grid; row += 1) {
    for (let column = 0; column < grid; column += 1) {
      vertices[(row * grid + column) * 2] = ((column + 0.5) / grid) * 2 - 1;
      vertices[(row * grid + column) * 2 + 1] = 1 - ((row + 0.5) / grid) * 2;
    }
  }
  const triangles = new Uint32Array((grid - 1) * (grid - 1) * 6);
  for (let row = 0, at = 0; row < grid - 1; row += 1) {
    for (let column = 0; column < grid - 1; column += 1) {
      const corner = row * grid + column;
      // Split each square along its flatter diagonal: the other one saws teeth into every cliff.
      const falling = Math.abs(born[corner]! - born[corner + grid + 1]!) < Math.abs(born[corner + 1]! - born[corner + grid]!);
      triangles.set(falling
        ? [corner, corner + grid + 1, corner + 1, corner, corner + grid, corner + grid + 1]
        : [corner, corner + grid, corner + 1, corner + 1, corner + grid, corner + grid + 1], at);
      at += 6;
    }
  }
  const mesh = (points: Float32Array, order?: Uint32Array) => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (order) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    }
    return array;
  };
  const landMesh = mesh(vertices, triangles);
  const seaMesh = mesh(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const place = (target: WebGLProgram) => (name: string) => gl.getUniformLocation(target, name);
  const landAt = names(place(land), ["M", "now", "rings", "clock", "texel", "index"]);
  const seaAt = names(place(sea), ["M", "now", "rings", "clock", "night"]);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(NIGHT[0], NIGHT[1], NIGHT[2], 1);

  let width = 1; let height = 1; let now = 1; let matrix = new Float32Array(16);
  let eye: readonly [number, number, number] = [0, 0, 1];
  const ground = (x: number, y: number) => {
    const column = Math.min(size - 1, Math.max(0, Math.floor(((x + 1) / 2) * size)));
    const row = Math.min(size - 1, Math.max(0, Math.floor(((y + 1) / 2) * size)));
    return Math.max(0, (now - born[row * size + column]!) * RELIEF_HEIGHT);
  };

  return {
    resize(nextWidth, nextHeight, ratio) {
      width = Math.max(1, nextWidth); height = Math.max(1, nextHeight);
      const pixelsWide = Math.round(width * ratio); const pixelsHigh = Math.round(height * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) { canvas.width = pixelsWide; canvas.height = pixelsHigh; }
    },
    draw({ ring, camera, clock, lift = 0.5, aside = 0.5 }) {
      now = ring / island.rings;
      ({ matrix, eye } = look(camera, width / height, aside * 2 - 1, 1 - lift * 2));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.useProgram(sea);
      gl.uniformMatrix4fv(seaAt.M!, false, matrix);
      gl.uniform1f(seaAt.now!, now); gl.uniform1f(seaAt.clock!, clock); gl.uniform3f(seaAt.night!, ...NIGHT);
      gl.bindVertexArray(seaMesh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.useProgram(land);
      gl.uniformMatrix4fv(landAt.M!, false, matrix);
      gl.uniform1f(landAt.now!, now); gl.uniform1f(landAt.rings!, island.rings);
      gl.uniform1f(landAt.texel!, 1 / size); gl.uniform1f(landAt.index!, Math.max(4, Math.round(island.rings / 11)));
      gl.bindVertexArray(landMesh);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_INT, 0);
    },
    project(x, y, raise = 0) {
      const base = ground(x, y);
      const z = base + raise;
      const point = [x, -y, z, 1];
      const clip = [0, 1, 3].map((row) => point.reduce((sum, value, column) => sum + value * matrix[column * 4 + row]!, 0));
      let hidden = false;
      for (let step = 1; step <= 28 && !hidden; step += 1) {
        const along = (step / 28) * 0.55;
        const px = x + (eye[0] - x) * along; const py = -y + (eye[1] + y) * along;
        if (Math.abs(px) > 1 || Math.abs(py) > 1) break;
        hidden = ground(px, -py) > z + (eye[2] - z) * along + 0.012;
      }
      return { left: (clip[0]! / clip[2]! / 2 + 0.5) * width, top: (0.5 - clip[1]! / clip[2]! / 2) * height, hidden };
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

function names<const Name extends string>(find: (name: string) => WebGLUniformLocation | null, list: readonly Name[]) {
  return Object.fromEntries(list.map((name) => [name, find(name)])) as Record<Name, WebGLUniformLocation | null>;
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const target = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(target, shader);
  }
  gl.linkProgram(target);
  return gl.getProgramParameter(target, gl.LINK_STATUS) ? target : null;
}

/** One pass of a 3 by 3 tent, which turns a sheer step into a slope the mesh can carry. */
function soften(cells: Float32Array, size: number): void {
  const from = cells.slice();
  for (let row = 1; row < size - 1; row += 1) {
    for (let column = 1; column < size - 1; column += 1) {
      const at = row * size + column;
      cells[at] = (from[at]! * 4 + (from[at - 1]! + from[at + 1]! + from[at - size]! + from[at + size]!) * 2
        + from[at - size - 1]! + from[at - size + 1]! + from[at + size - 1]! + from[at + size + 1]!) / 16;
    }
  }
}

function blur(cells: Float32Array, size: number, reach: number): Float32Array {
  const across = new Float32Array(cells.length);
  const out = new Float32Array(cells.length);
  const pass = (from: Float32Array, to: Float32Array, step: number, stride: number) => {
    for (let line = 0; line < size; line += 1) {
      const start = line * stride;
      const at = (index: number) => from[start + Math.min(size - 1, Math.max(0, index)) * step]!;
      let sum = 0;
      for (let index = -reach; index <= reach; index += 1) sum += at(index);
      for (let index = 0; index < size; index += 1) {
        to[start + index * step] = sum / (reach * 2 + 1);
        sum += at(index + reach + 1) - at(index - reach);
      }
    }
  };
  pass(cells, across, 1, size);
  pass(across, out, size, 1);
  return out;
}

/** March towards the light once per cell; soft where the shadow has travelled far. */
async function shade(born: Float32Array, size: number, rest: () => Promise<void>): Promise<Float32Array> {
  const out = new Float32Array(born.length);
  const flat = Math.hypot(LIGHT[0], LIGHT[1]);
  const stepX = LIGHT[0] / flat; const stepY = -LIGHT[1] / flat;
  const climb = (LIGHT[2] / flat) * (2 / size) * 0.72;
  for (let row = 0; row < size; row += 1) {
    if (row % 48 === 0) await rest();
    for (let column = 0; column < size; column += 1) {
      const own = -born[row * size + column]! * RELIEF_HEIGHT;
      let open = 1;
      for (let step = 1; step < 64 && open > 0; step += 1) {
        const travel = step * 1.7;
        const x = Math.round(column + stepX * travel); const y = Math.round(row + stepY * travel);
        if (x < 0 || y < 0 || x >= size || y >= size) break;
        const over = -born[y * size + x]! * RELIEF_HEIGHT - own - climb * travel;
        if (over > 0) open = Math.min(open, Math.max(0, 1 - over * 24));
      }
      out[row * size + column] = open;
    }
  }
  return blur(out, size, 1);
}

function look(camera: ReliefCamera, aspect: number, aside: number, shift: number) {
  const { turn, tilt, distance, x, y } = camera;
  const target = [x, -y, 0.06] as const;
  const flat = Math.cos(tilt);
  const back = [Math.sin(turn) * flat, -Math.cos(turn) * flat, Math.sin(tilt)] as const;
  const eye = [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance] as const;
  const right = [Math.cos(turn), Math.sin(turn), 0] as const;
  const up = [-Math.sin(turn) * Math.sin(tilt), Math.cos(turn) * Math.sin(tilt), flat] as const;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const zoom = 1 / Math.tan(FIELD_OF_VIEW / 2);
  // A tall screen is fitted by width, so a phone sees the whole island.
  const wide = aspect >= 1.25 ? zoom / aspect : zoom / 1.25;
  const high = wide * aspect;
  const near = 0.1; const far = 30;
  const a = (far + near) / (near - far); const b = (2 * far * near) / (near - far);
  const matrix = new Float32Array(16);
  for (let column = 0; column < 3; column += 1) {
    const depth = -back[column]!;
    matrix[column * 4] = right[column]! * wide + aside * depth;
    matrix[column * 4 + 1] = up[column]! * high + shift * depth;
    matrix[column * 4 + 2] = back[column]! * a;
    matrix[column * 4 + 3] = depth;
  }
  matrix[12] = -dot(right, eye) * wide + aside * dot(back, eye);
  matrix[13] = -dot(up, eye) * high + shift * dot(back, eye);
  matrix[14] = -dot(back, eye) * a + b;
  matrix[15] = dot(back, eye);
  return { matrix, eye };
}
