// volley-net.js
// Three.js scene rendering a volleyball net with wind animation using existing UI controls

// Ensure canvas exists
const canvas = document.getElementById('glCanvas');
if (!canvas) {
  console.error('Canvas #glCanvas not found');
}

// Renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.setPixelRatio(window.devicePixelRatio || 1);
renderer.shadowMap.enabled = true;

// Scene & camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000); // black

const camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
camera.position.set(9, 4, 9);
camera.lookAt(0, 2.3, 0);

// Orbit controls (if available from inline script in index)
let controls;
if (typeof THREE.OrbitControls !== 'undefined') {
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 2.3, 0);
  controls.enableDamping = true;
}

// Lights
const hemi = new THREE.HemisphereLight(0xffffff, 0x303030, 0.6);
scene.add(hemi);

const dir = new THREE.DirectionalLight(0xffffff, 0.9);
dir.position.set(6, 10, 6);
dir.castShadow = true;
dir.shadow.mapSize.set(2048, 2048);
scene.add(dir);

// Ground
const groundMat = new THREE.MeshStandardMaterial({ color: 0x3a5f2a, roughness: 1, metalness: 0 });
const groundGeo = new THREE.PlaneGeometry(40, 20);
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Dimensions (meters, approximate)
const netWidth = 9.5;
const netHeight = 1.0;
const postHeight = 2.55;
const netTopHeight = 2.43;
const postOffset = netWidth / 2 + 0.2;

// Posts
const postMat = new THREE.MeshStandardMaterial({ color: 0x3b4c7a, metalness: 0.2, roughness: 0.6 });
const postGeo = new THREE.CylinderGeometry(0.06, 0.06, postHeight, 24);
const postLeft = new THREE.Mesh(postGeo, postMat);
postLeft.position.set(-postOffset, postHeight / 2, 0);
postLeft.castShadow = true; postLeft.receiveShadow = true;
scene.add(postLeft);

const postRight = new THREE.Mesh(postGeo, postMat);
postRight.position.set(postOffset, postHeight / 2, 0);
postRight.castShadow = true; postRight.receiveShadow = true;
scene.add(postRight);

// Top tape white, bottom tape black
const tapeMatTop = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.0 });
const tapeMatBottom = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8, metalness: 0.0 });
const tapeThickness = 0.03;
const tapeDepth = 0.02;
const tapeGeo = new THREE.BoxGeometry(netWidth, tapeThickness, tapeDepth);
const tapeTop = new THREE.Mesh(tapeGeo, tapeMatTop);
tapeTop.position.set(0, netTopHeight, 0);
tapeTop.castShadow = false; tapeTop.receiveShadow = false;
scene.add(tapeTop);

const tapeBottom = new THREE.Mesh(tapeGeo, tapeMatBottom);
tapeBottom.position.set(0, netTopHeight - netHeight, 0);
scene.add(tapeBottom);

// Vertical edge cables (binding the net to top/bottom tapes)
const cableMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.7, metalness: 0.1 });
const cableRadius = 0.008;
const cableGeo = new THREE.CylinderGeometry(cableRadius, cableRadius, netHeight, 12);

// Left edge cable
const cableLeft = new THREE.Mesh(cableGeo, cableMat);
cableLeft.position.set(-netWidth / 2, netTopHeight - netHeight / 2, 0);
scene.add(cableLeft);

// Right edge cable
const cableRight = new THREE.Mesh(cableGeo, cableMat);
cableRight.position.set(netWidth / 2, netTopHeight - netHeight / 2, 0);
scene.add(cableRight);

// Procedural net texture: top horizontal line white, other grid black
function makeNetTexture() {
  const w = 1024, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 2;
  const cellW = 20, cellH = 20;
  // vertical lines (black)
  ctx.strokeStyle = '#111';
  for (let x = 0; x <= w; x += cellW) {
    ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
  }
  // horizontal lines (black) except the very top
  for (let y = cellH; y <= h; y += cellH) {
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
  }
  // topmost line (white)
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, 0.5); ctx.lineTo(w, 0.5); ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}

// Net plane - increased segments for smoother deformation
const netSegmentsX = 95; // Much finer horizontal subdivision
const netSegmentsY = 24; // Finer vertical subdivision
const netGeo = new THREE.PlaneGeometry(netWidth, netHeight, netSegmentsX, netSegmentsY);
const netTex = makeNetTexture();
const netMat = new THREE.MeshStandardMaterial({ 
  color: 0xffffff, 
  map: netTex, 
  transparent: true, 
  side: THREE.DoubleSide, 
  roughness: 0.9, 
  metalness: 0,
  opacity: 0.95
});
const netMesh = new THREE.Mesh(netGeo, netMat);
netMesh.position.y = netTopHeight - netHeight / 2;
netMesh.castShadow = false;
netMesh.receiveShadow = false;
scene.add(netMesh);

// Store original positions for wind deformation
const originalPos = netGeo.attributes.position.array.slice();

// Pre-calculate vertex weights for edge anchoring (CRITICAL for preventing disconnect)
const vertexWeights = new Float32Array(netGeo.attributes.position.count);
const halfW = netWidth / 2;
const halfH = netHeight / 2;

for (let i = 0; i < netGeo.attributes.position.count; i++) {
  const x = originalPos[i * 3 + 0];
  const y = originalPos[i * 3 + 1];
  
  // Distance from edges (0 = at edge, 1 = at center)
  const xDist = 1.0 - Math.pow(Math.abs(x) / halfW, 2.5); // Power curve for smoother falloff
  const yTop = 1.0 - Math.pow((y - (-halfH)) / netHeight, 3.0); // Bottom moves more than top
  const yBottom = Math.pow((y - (-halfH)) / netHeight, 1.5); // Exponential for natural drape
  
  // Combine: edges are fully locked (weight=0), center is free (weight=1)
  const edgeLock = xDist * Math.min(yTop, yBottom);
  
  // Lock top edge completely (within 5% of top)
  const topEdgeLock = (y > (halfH - netHeight * 0.05)) ? 0.0 : 1.0;
  
  // Lock side edges completely (within 2% of sides)
  const sideEdgeLock = (Math.abs(x) > (halfW - netWidth * 0.02)) ? 0.0 : 1.0;
  
  vertexWeights[i] = edgeLock * topEdgeLock * sideEdgeLock;
}

// Guy ropes removed per request

// Animation state (hooked to UI)
let windIntensity = 0.5; // 0..1
let windDirection = 0;  // degrees (0 = North, 90 = East, 180 = South, 270 = West)
let animationSpeed = 0.5; // 0..1
let time = 0;

// UI wiring
const windIntensityEl = document.getElementById('windIntensity');
const windIntensityVal = document.getElementById('windIntensityValue');
if (windIntensityEl) {
  windIntensityEl.addEventListener('input', (e) => {
    windIntensity = e.target.value / 100;
    if (windIntensityVal) windIntensityVal.textContent = e.target.value;
  });
}

// Wind direction from compass (replaces slider)
window.addEventListener('windDirectionChange', (e) => {
  windDirection = e.detail.angle;
  console.log('Wind direction updated:', windDirection);
});

// Fallback: try to get initial value from global if compass loaded first
if (typeof window.getWindDirection === 'function') {
  windDirection = window.getWindDirection();
}

const animSpeedEl = document.getElementById('animationSpeed');
const animSpeedVal = document.getElementById('animationSpeedValue');
if (animSpeedEl) {
  animSpeedEl.addEventListener('input', (e) => {
    animationSpeed = e.target.value / 100;
    if (animSpeedVal) animSpeedVal.textContent = e.target.value;
  });
}

const camRotEl = document.getElementById('cameraRotation');
const camRotVal = document.getElementById('cameraRotationValue');
if (camRotEl) {
  camRotEl.addEventListener('input', (e) => {
    const deg = parseFloat(e.target.value);
    const rad = THREE.MathUtils.degToRad(deg);
    const radius = 12;
    camera.position.x = Math.sin(rad) * radius;
    camera.position.z = Math.cos(rad) * radius;
    camera.lookAt(0, 2.3, 0);
    if (camRotVal) camRotVal.textContent = deg + '°';
  });
}

// Wind deformation function - improved physics and edge handling
function deformNet(deltaTime) {
  const posAttr = netGeo.attributes.position;
  const arr = posAttr.array;
  const wRad = THREE.MathUtils.degToRad(windDirection);
  const dirX = Math.cos(wRad);
  const dirZ = Math.sin(wRad);
  
  // Reduced max displacement for more realistic behavior
  const ampBase = 0.12 * windIntensity; // Reduced from 0.25
  const speed = 1.5 + 2.5 * animationSpeed;

  const halfW = netWidth / 2;
  const halfH = netHeight / 2;

  for (let i = 0; i < arr.length; i += 3) {
    const idx = i / 3;
    const ox = originalPos[i + 0];
    const oy = originalPos[i + 1];
    const oz = originalPos[i + 2];

    // Use pre-calculated vertex weight (0 = locked, 1 = free)
    const weight = vertexWeights[idx];
    
    if (weight < 0.001) {
      // Vertex is locked at edge - no movement
      arr[i + 0] = ox;
      arr[i + 1] = oy;
      arr[i + 2] = oz;
      continue;
    }

    // Multiple wave frequencies for natural cloth movement
    const phaseX = (ox / halfW) * Math.PI * 2.0;
    const phaseY = (oy / halfH) * Math.PI * 1.5;
    const combinedPhase = phaseX + phaseY * 0.5;

    // Primary wave (slow, large)
    const wave1 = Math.sin(time * speed + combinedPhase);
    
    // Secondary wave (faster, smaller, offset phase)
    const wave2 = Math.sin(time * speed * 2.3 + combinedPhase * 1.7 + Math.PI / 3) * 0.3;
    
    // Tertiary ripple (even faster, very small)
    const wave3 = Math.sin(time * speed * 4.5 + phaseX * 3.0) * 0.15;
    
    const combinedWave = (wave1 + wave2 + wave3) / 1.45;
    
    // Apply wind direction with smooth amplitude
    const sway = combinedWave * ampBase * weight;
    
    // Wind pushes primarily in Z direction (perpendicular to net)
    const dz = sway * dirZ;
    
    // Slight horizontal displacement (X direction) 
    const dx = sway * dirX * 0.1;
    
    // Gravity drape effect: lower parts sag slightly more when wind pushes
    const gravityDrape = (1.0 - (oy + halfH) / netHeight) * Math.abs(sway) * 0.08;

    // Base position with wind effect
      arr[i + 0] = ox + dx;
      arr[i + 1] = oy - gravityDrape;
      arr[i + 2] = oz + dz;
  }
  
  posAttr.needsUpdate = true;
  netGeo.computeVertexNormals(); // Recalculate normals for proper lighting

  // Minimal tape rotation for subtle effect
  const tapeSwayAmount = Math.sin(time * speed) * windIntensity * 0.01;
  tapeTop.rotation.y = tapeSwayAmount * Math.sin(wRad);
  tapeBottom.rotation.y = tapeSwayAmount * Math.sin(wRad) * 0.5;
}

// Render loop
function render() {
  time += 0.016;
  
    // Apply wind deformation
  deformNet(0.016);
  
  if (controls) controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(render);
}
render();

// Resize handling
function onResize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
onResize();
