import { createSnow } from './snow.js';
import { bindShake } from './shake.js';

const canvas = document.querySelector('canvas');
const loading = document.querySelector('.loading');
const snowButton = document.querySelector('#snow');
const sensorButton = document.querySelector('#sensor');
const lampButton = document.querySelector('#lamp');
const hint = document.querySelector('#hint');

async function start() {
  const T = window.THREE;
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .91;
  renderer.setClearColor(0x000000, 0);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, 0.05, 45);
  const controls = new T.OrbitControls(camera, canvas);
  controls.target.set(0, 1.25, 0);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minPolarAngle = .42;
  controls.maxPolarAngle = Math.PI * .51;
  const viewDirection = new T.Vector3(.18, .36, 1).normalize();
  let lastFit = 0;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w/h;
    camera.updateProjectionMatrix();
    const halfAngle = Math.atan(Math.tan(T.MathUtils.degToRad(camera.fov/2)) * Math.min(1, camera.aspect));
    const fit = (w > h ? 2.85 : 2.45) / Math.sin(halfAngle);
    const vector = lastFit ? camera.position.clone().sub(controls.target).multiplyScalar(fit/lastFit) : viewDirection.clone().multiplyScalar(fit);
    camera.position.copy(controls.target).add(vector);
    controls.minDistance = Math.max(4, fit*.57);
    controls.maxDistance = fit*1.7;
    controls.update();
    lastFit = fit;
  }
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();

  scene.add(new T.HemisphereLight(0xfff3dc, 0x687d9b, .79));
  const key = new T.DirectionalLight(0xffdbad, .93);
  key.position.set(-3, 5, 4); scene.add(key);
  const rim = new T.DirectionalLight(0xc8e4ff, .65);
  rim.position.set(3, 3, -2); scene.add(rim);

  const loader = new T.GLTFLoader();
  async function model(name) {
    const {scene: object} = await loader.loadAsync(new URL(name+'.glb', import.meta.url).href);
    object.name = name;
    scene.add(object);
    return object;
  }
  const names = ['snowfield','base','glass','house-lite','pine-tall','pine-mid','pine-small','snowman','sign','lamp'];
  const [ground, , glass, house, tall, mid, small, snowman, sign, lamp] = await Promise.all(names.map(model));
  const ray = new T.Raycaster(), down = new T.Vector3(0,-1,0);
  ground.scale.y = 1.3;
  ground.updateMatrixWorld(true);
  function setOnSnow(object, x, z, scale = 1, turn = 0) {
    ray.set(new T.Vector3(x,2,z), down);
    const height = ray.intersectObject(ground,true)[0]?.point.y ?? .16;
    object.position.set(x,height-.006,z);
    object.rotation.y = turn;
    object.scale.setScalar(scale);
  }
  setOnSnow(house, -.14, .11, 1.77);
  setOnSnow(tall, -1.23, -.18, .9, .45);
  setOnSnow(mid, .98, -.53, 1.08, -.35);
  setOnSnow(small, 1.30, -.09, .94, .18);
  setOnSnow(snowman, -.97, .81, 1, .18);
  setOnSnow(sign, .63, 1.01, 1.03, -.16);
  setOnSnow(lamp, 1.16, .50, .92, -.22);

  const bulb = lamp.getObjectByName('bulb');
  if (!bulb?.material) throw new Error('路灯缺少 bulb 网格');
  const lit = bulb.material.clone();
  const dark = lit.clone();
  if (dark.emissive) dark.emissive.setHex(0x000000);
  dark.color.setHex(0x766f60);
  lampButton.disabled = false;
  lampButton.addEventListener('click', () => {
    const on = lampButton.getAttribute('aria-pressed') !== 'true';
    bulb.material = on ? lit : dark;
    lampButton.setAttribute('aria-pressed', String(on));
  });
  glass.traverse(mesh => { if (mesh.isMesh) mesh.renderOrder = 4; });
  const snow = createSnow(scene, 2.25, {THREE:T,centerY:1.35,floorY:.16 * ground.scale.y});
  snowButton.disabled = sensorButton.disabled = false;
  const messages = {
    ready:'拖动旋转，双指缩放', enabled:'已启用手机摇雪', requesting:'正在请求动作传感器权限…',
    unavailable:'此设备可以用「摇下雪」体验。', denied:'动作权限未开启，可以点「摇下雪」。'
  };
  bindShake(sensorButton, () => snow.shake(), status => {
    hint.textContent = messages[status] || messages.ready;
    if (status === 'enabled') sensorButton.textContent = '手机摇雪已启用';
  });
  snowButton.addEventListener('click', () => snow.shake());
  let last = 0;
  function draw(now) {
    const dt = last ? Math.min((now-last)/1000,.1) : 0;
    last = now;
    snow.update(dt);
    controls.update();
    renderer.render(scene,camera);
    requestAnimationFrame(draw);
  }
  window.addEventListener('pageshow',()=>{last=0});
  loading.hidden = true;
  document.body.dataset.ready='true';
  requestAnimationFrame(draw);
}
start().catch(error => {
  loading.textContent='雪景未能载入。请刷新页面或换用支持 WebGL 的浏览器。';
  console.error(error);
});
