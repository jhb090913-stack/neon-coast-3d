(() => {
  "use strict";
  const T = window.THREE;
  const canvas = document.querySelector("#game");
  const map = document.querySelector("#minimap");
  const mapCtx = map.getContext("2d");
  const toast = document.querySelector("#toast");
  const WORLD = 1100, GRID = 110, ROAD = 19;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b = 0) => {
    const n = Math.sin(a * 127.1 + b * 311.7 + 91.37) * 43758.5453;
    return n - Math.floor(n);
  };
  if (!T) {
    toast.textContent = "3D 엔진을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.";
    toast.classList.add("show");
    return;
  }

  let width = innerWidth, height = innerHeight, started = false;
  let lastTime = 0, toastTimer = 0, wanted = 0, cash = 12850;
  let onFoot = false, missionStage = 0, missionIndex = 1;
  const keys = new Set(), buildings = [], police = [];
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
  renderer.setSize(width, height, false);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.82;

  const scene = new T.Scene();
  scene.background = new T.Color("#b57970");
  scene.fog = new T.Fog("#b57970", 340, 1050);
  const camera = new T.PerspectiveCamera(62, width / height, 0.1, 1400);
  scene.add(new T.HemisphereLight("#cadce2", "#28372e", 0.68));
  const sun = new T.DirectionalLight("#ffe0b6", 1.25);
  sun.position.set(-130, 240, 90);
  scene.add(sun);
  const fill = new T.DirectionalLight("#6ab5cb", 0.24);
  fill.position.set(100, 35, -120);
  scene.add(fill);

  function mat(color, roughness = 0.86, extra = {}) {
    return new T.MeshStandardMaterial({ color, roughness, ...extra });
  }
  function box(parent, x, y, z, sx, sy, sz, material, rotationY = 0) {
    const mesh = new T.Mesh(new T.BoxGeometry(sx, sy, sz), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    parent.add(mesh);
    return mesh;
  }
  function flatBox(x, y, z, sx, sy, sz, material) {
    return box(scene, x, y, z, sx, sy, sz, material);
  }

  const groundMat = mat("#43503d");
  flatBox(0, -0.75, 0, WORLD + 240, 1, WORLD + 240, groundMat);
  // Ocean and pale sand make the edge of the city easy to read.
  flatBox(685, -0.12, 0, 90, 0.12, WORLD + 260, mat("#9b795b"));
  flatBox(1010, -0.1, 0, 620, 0.15, WORLD + 260, mat("#18747c", 0.35, { metalness: 0.15 }));
  const waterLineMat = mat("#45afb0", 0.35, { emissive: "#14575c", emissiveIntensity: 0.25 });
  flatBox(731, 0, 0, 2, 0.08, WORLD + 260, waterLineMat);

  const roadMat = mat("#282e31", 0.96);
  const curbMat = mat("#6b6d63");
  const sidewalkMat = mat("#777568");
  const yellowLine = mat("#d7bb69", 0.7, { emissive: "#654e25", emissiveIntensity: 0.15 });
  const whiteLine = mat("#c9c9ba", 0.75);
  const roadCenters = [];
  for (let i = -5; i <= 5; i++) roadCenters.push(i * GRID);
  for (const c of roadCenters) {
    flatBox(c, -0.2, 0, ROAD, 0.35, WORLD + 150, roadMat);
    flatBox(0, -0.2, c, WORLD + 150, 0.35, ROAD, roadMat);
    for (const side of [-1, 1]) {
      flatBox(c + side * 11.3, -0.04, 0, 2.7, 0.12, WORLD + 150, sidewalkMat);
      flatBox(0, -0.04, c + side * 11.3, WORLD + 150, 0.12, 2.7, sidewalkMat);
      flatBox(c + side * 9.5, 0.015, 0, 0.22, 0.06, WORLD + 140, curbMat);
      flatBox(0, 0.015, c + side * 9.5, WORLD + 140, 0.06, 0.22, curbMat);
    }
  }
  // Static, world-space lane paint: markings stay attached to asphalt.
  function makeDashInstances(orientation, offset, material, length, spacing) {
    const count = roadCenters.length * Math.ceil((WORLD + 100) / spacing);
    const geometry = new T.BoxGeometry(0.24, 0.035, length);
    const mesh = new T.InstancedMesh(geometry, material, count);
    const dummy = new T.Object3D();
    let index = 0;
    for (const c of roadCenters) {
      for (let p = -WORLD / 2; p <= WORLD / 2; p += spacing) {
        if (orientation === "z") dummy.position.set(c + offset, 0.015, p);
        else dummy.position.set(p, 0.015, c + offset);
        dummy.rotation.set(0, orientation === "x" ? Math.PI / 2 : 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(index++, dummy.matrix);
      }
    }
    mesh.count = index;
    scene.add(mesh);
  }
  makeDashInstances("z", -1.1, yellowLine, 3.2, 15);
  makeDashInstances("z", 1.1, yellowLine, 3.2, 15);
  makeDashInstances("x", -1.1, yellowLine, 3.2, 15);
  makeDashInstances("x", 1.1, yellowLine, 3.2, 15);
  for (const side of [-1, 1]) {
    makeDashInstances("z", side * 5.1, whiteLine, 2.2, 11);
    makeDashInstances("x", side * 5.1, whiteLine, 2.2, 11);
  }

  const buildingMaterials = ["#a98769", "#87978a", "#b19a78", "#89817b", "#b18468", "#829698"].map(c => mat(c));
  const roofMaterials = ["#625c54", "#77685b", "#5e6662", "#88745c"].map(c => mat(c));
  const windowGeo = new T.BoxGeometry(1, 1, 0.1);
  const windowMat = new T.MeshStandardMaterial({
    color: "#ffe3a3", emissive: "#ffb957", emissiveIntensity: 0.8, roughness: 0.32
  });
  const windows = new T.InstancedMesh(windowGeo, windowMat, 9000);
  const winDummy = new T.Object3D();
  let windowCount = 0;
  const parkMat = mat("#34533c");
  const parkEdgeMat = mat("#74845b");
  const trunkMat = mat("#725340");
  const leafMat = mat("#1e6654", 0.92);
  function addPalm(x, z, scale = 1) {
    const palm = new T.Group();
    palm.position.set(x, 0, z);
    palm.scale.setScalar(scale);
    const trunk = new T.Mesh(new T.CylinderGeometry(0.24, 0.42, 7.5, 7), trunkMat);
    trunk.position.y = 3.75;
    trunk.rotation.z = -0.09;
    palm.add(trunk);
    for (let i = 0; i < 6; i++) {
      const leaf = new T.Mesh(new T.ConeGeometry(1.05, 5.4, 5), leafMat);
      const a = i * Math.PI / 3;
      leaf.position.set(Math.cos(a) * 1.5, 7.1, Math.sin(a) * 1.5);
      leaf.rotation.z = -0.75;
      leaf.rotation.y = -a;
      palm.add(leaf);
    }
    scene.add(palm);
  }
  const collision = [];
  for (let ix = -5; ix < 5; ix++) {
    for (let iz = -5; iz < 5; iz++) {
      const cx = ix * GRID + GRID / 2, cz = iz * GRID + GRID / 2;
      const lotW = GRID - ROAD - 9, lotD = GRID - ROAD - 9;
      if (rand(ix + 31, iz + 73) < 0.12) {
        flatBox(cx, -0.08, cz, lotW, 0.18, lotD, parkMat);
        for (let n = 0; n < 4; n++) {
          const tx = cx + (rand(ix + n, iz + 2) - 0.5) * (lotW - 14);
          const tz = cz + (rand(ix + 4, iz + n) - 0.5) * (lotD - 14);
          addPalm(tx, tz, 0.64 + rand(n, ix) * 0.25);
        }
        continue;
      }
      const parts = rand(ix + 5, iz + 4) > 0.79 ? 2 : 1;
      for (let b = 0; b < parts; b++) {
        const gap = parts === 2 ? 5 : 0;
        const bw = parts === 2 ? (lotW - gap) / 2 : lotW * (0.58 + rand(ix + b, iz + 1) * 0.35);
        const bd = lotD * (0.58 + rand(ix + 2, iz + b) * 0.35);
        const bx = cx + (parts === 2 ? (b ? 1 : -1) * (bw / 2 + gap / 2) : (rand(ix + 12, iz + b) - 0.5) * (lotW - bw));
        const bz = cz + (rand(ix + b + 3, iz + 8) - 0.5) * (lotD - bd);
        const height = 15 + rand(ix + b + 40, iz + 9) * 43;
        const geometry = new T.BoxGeometry(bw, height, bd);
        const material = buildingMaterials[Math.floor(rand(ix + 2, iz + b + 3) * buildingMaterials.length)];
        const building = new T.Mesh(geometry, material);
        building.position.set(bx, height / 2, bz);
        scene.add(building);
        const roof = new T.Mesh(new T.BoxGeometry(bw * 0.92, 0.65, bd * 0.92), roofMaterials[Math.floor(rand(ix, iz + b + 9) * roofMaterials.length)]);
        roof.position.set(bx, height + 0.25, bz);
        scene.add(roof);
        collision.push({ minX: bx - bw / 2 - 1.4, maxX: bx + bw / 2 + 1.4, minZ: bz - bd / 2 - 1.4, maxZ: bz + bd / 2 + 1.4 });
        for (let floor = 2.8; floor < height - 1.1; floor += 3.2) {
          for (let k = -2; k <= 2; k++) {
            const wx = bx + k * Math.min(4.1, bw / 6);
            for (const face of [-1, 1]) {
              winDummy.position.set(wx, floor, bz + face * (bd / 2 + 0.08));
              winDummy.rotation.set(0, 0, 0);
              winDummy.scale.set(1.15, 1.35, 1);
              winDummy.updateMatrix();
              if (windowCount < windows.instanceMatrix.count) windows.setMatrixAt(windowCount++, winDummy.matrix);
            }
          }
          for (let k = -2; k <= 2; k++) {
            const wz = bz + k * Math.min(4.1, bd / 6);
            for (const face of [-1, 1]) {
              winDummy.position.set(bx + face * (bw / 2 + 0.08), floor, wz);
              winDummy.rotation.set(0, Math.PI / 2, 0);
              winDummy.scale.set(1.15, 1.35, 1);
              winDummy.updateMatrix();
              if (windowCount < windows.instanceMatrix.count) windows.setMatrixAt(windowCount++, winDummy.matrix);
            }
          }
        }
      }
    }
  }
  windows.count = windowCount;
  windows.instanceMatrix.needsUpdate = true;
  scene.add(windows);

  // Palms and street lamps along the beach promenade.
  for (let z = -500; z <= 500; z += 45) {
    addPalm(650 + Math.sin(z * 0.04) * 4, z, 0.82 + rand(z, 2) * 0.3);
  }
  const poleMat = mat("#313d3c", 0.7);
  const lampMat = new T.MeshStandardMaterial({ color: "#fff1bd", emissive: "#ffcf75", emissiveIntensity: 1.7 });
  for (const x of roadCenters) for (const z of roadCenters) {
    for (const side of [-1, 1]) {
      const px = x + side * 14.5, pz = z + 14.5;
      const pole = new T.Mesh(new T.CylinderGeometry(0.13, 0.18, 8, 7), poleMat);
      pole.position.set(px, 4, pz);
      scene.add(pole);
      const lamp = new T.Mesh(new T.SphereGeometry(0.5, 8, 6), lampMat);
      lamp.position.set(px, 8.1, pz);
      scene.add(lamp);
    }
  }

  function makeCar(color, isPolice = false) {
    const group = new T.Group();
    const bodyMat = mat(color, 0.35, { metalness: 0.12 });
    const glassMat = new T.MeshStandardMaterial({ color: "#18333a", roughness: 0.22, metalness: 0.28 });
    const tireMat = mat("#171a1a", 0.95);
    const trimMat = mat("#d4d4c3", 0.35, { metalness: 0.35 });
    box(group, 0, 0.82, 0, 2.15, 0.72, 4.35, bodyMat);
    box(group, 0, 1.39, 0.32, 1.72, 0.63, 2.1, bodyMat);
    box(group, 0, 1.45, -0.25, 1.55, 0.48, 1.05, glassMat);
    box(group, 0, 1.43, 0.95, 1.45, 0.46, 0.73, glassMat);
    box(group, 0, 0.47, -2.17, 1.45, 0.12, 0.12, trimMat);
    for (const x of [-1.1, 1.1]) for (const z of [-1.38, 1.38]) {
      const wheel = new T.Mesh(new T.CylinderGeometry(0.43, 0.43, 0.34, 12), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.43, z);
      group.add(wheel);
      const hub = new T.Mesh(new T.CylinderGeometry(0.18, 0.18, 0.36, 10), trimMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.43, z);
      group.add(hub);
    }
    for (const x of [-0.72, 0.72]) {
      const head = new T.Mesh(new T.BoxGeometry(0.42, 0.2, 0.08), lampMat);
      head.position.set(x, 0.92, -2.21);
      group.add(head);
      const tail = new T.Mesh(new T.BoxGeometry(0.35, 0.18, 0.08), mat("#c74238", 0.4, { emissive: "#68130f", emissiveIntensity: 0.6 }));
      tail.position.set(x, 0.9, 2.21);
      group.add(tail);
    }
    if (isPolice) {
      box(group, 0, 1.77, 0.05, 0.88, 0.16, 0.26, mat("#262a2a"));
      const red = new T.Mesh(new T.BoxGeometry(0.35, 0.17, 0.25), new T.MeshStandardMaterial({ color: "#f14d4d", emissive: "#e62323", emissiveIntensity: 1.5 }));
      const blue = new T.Mesh(new T.BoxGeometry(0.35, 0.17, 0.25), new T.MeshStandardMaterial({ color: "#54d9ff", emissive: "#148cff", emissiveIntensity: 1.5 }));
      red.position.set(-0.2, 1.84, 0.05); blue.position.set(0.2, 1.84, 0.05);
      group.add(red, blue);
    }
    return group;
  }
  const car = makeCar("#d3ed63");
  scene.add(car);
  car.position.set(0, 0, 0);
  const character = new T.Group();
  const body = new T.Mesh(new T.SphereGeometry(0.56, 12, 10), mat("#db7251"));
  body.scale.set(0.9, 1.35, 0.75);
  body.position.y = 1.15;
  const head = new T.Mesh(new T.SphereGeometry(0.34, 12, 10), mat("#c98e6c"));
  head.position.y = 2.12;
  const hair = new T.Mesh(new T.SphereGeometry(0.35, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.48), mat("#332b25"));
  hair.position.y = 2.19;
  character.add(body, head, hair);
  character.visible = false;
  scene.add(character);

  const player = { x: 0, z: 0, yaw: 0, speed: 0, skid: false };
  const cameraTarget = new T.Vector3(0, 1.1, 0);
  const desiredCamera = new T.Vector3();
  camera.position.set(0, 8, 17);
  camera.lookAt(0, 1, -7);
  const objectiveMat = new T.MeshStandardMaterial({ color: "#d9ff5a", emissive: "#b2df3c", emissiveIntensity: 1.3, transparent: true, opacity: 0.85 });
  let objective = null;
  let pickup = new T.Vector3(110, 0, 0);
  let dropoff = new T.Vector3(-220, 0, 110);
  function setObjective(position, label) {
    if (objective) scene.remove(objective);
    objective = new T.Group();
    objective.position.copy(position);
    const ring = new T.Mesh(new T.TorusGeometry(3.0, 0.22, 8, 36), objectiveMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.28;
    objective.add(ring);
    const beam = new T.Mesh(new T.CylinderGeometry(0.18, 1.7, 10, 20, 1, true), new T.MeshBasicMaterial({ color: missionStage === 0 ? "#d9ff5a" : "#5be5dc", transparent: true, opacity: 0.16, side: T.DoubleSide }));
    beam.position.y = 5;
    objective.add(beam);
    const marker = new T.Mesh(new T.ConeGeometry(0.85, 1.7, 4), objectiveMat);
    marker.position.y = 10;
    objective.add(marker);
    objective.userData.label = label;
    scene.add(objective);
  }
  setObjective(pickup, "PICK UP");

  function showToast(text) {
    toast.innerHTML = text;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }
  function setWanted(n) {
    wanted = clamp(n, 0, 5);
    document.querySelector("#wanted").innerHTML = Array.from({ length: 5 }, (_, i) =>
      `<span class="${i < wanted ? "on" : ""}">★</span>`).join("");
  }
  setWanted(0);
  function actorPosition() {
    return onFoot ? character.position : car.position;
  }
  const actorForward = new T.Vector3();
  function isBlocked(x, z) {
    for (const b of collision) if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return true;
    return false;
  }
  const pressed = new Set();
  addEventListener("keydown", e => {
    const k = e.key.toLowerCase();
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    if (!keys.has(k)) pressed.add(k);
    keys.add(k);
  });
  addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  function drawMap() {
    const size = 150, scale = size / WORLD;
    mapCtx.fillStyle = "#172326"; mapCtx.fillRect(0, 0, size, size);
    mapCtx.fillStyle = "#28777a"; mapCtx.fillRect(138, 0, 12, size);
    mapCtx.strokeStyle = "#56605a"; mapCtx.lineWidth = 2;
    for (const p of roadCenters) {
      const n = (p + WORLD / 2) * scale;
      mapCtx.beginPath(); mapCtx.moveTo(n, 0); mapCtx.lineTo(n, size); mapCtx.stroke();
      mapCtx.beginPath(); mapCtx.moveTo(0, n); mapCtx.lineTo(size, n); mapCtx.stroke();
    }
    const goal = missionStage === 0 ? pickup : dropoff;
    mapCtx.fillStyle = missionStage === 0 ? "#d9ff5a" : "#52e5d4";
    mapCtx.beginPath(); mapCtx.arc((goal.x + WORLD / 2) * scale, (goal.z + WORLD / 2) * scale, 3.2, 0, Math.PI * 2); mapCtx.fill();
    for (const p of police) {
      mapCtx.fillStyle = "#ef5b58";
      mapCtx.fillRect((p.mesh.position.x + WORLD / 2) * scale - 1, (p.mesh.position.z + WORLD / 2) * scale - 1, 3, 3);
    }
    const actor = actorPosition(), mx = (actor.x + WORLD / 2) * scale, mz = (actor.z + WORLD / 2) * scale;
    mapCtx.fillStyle = "#fff"; mapCtx.beginPath(); mapCtx.arc(mx, mz, 3, 0, Math.PI * 2); mapCtx.fill();
    mapCtx.strokeStyle = "#d9ff5a"; mapCtx.lineWidth = 1; mapCtx.beginPath(); mapCtx.arc(mx, mz, 5, 0, Math.PI * 2); mapCtx.stroke();
  }
  function updateHUD() {
    const actor = actorPosition();
    document.querySelector("#speed").textContent = onFoot ? "---" : String(Math.round(Math.abs(player.speed) * 3.6)).padStart(3, "0");
    document.querySelector(".unit").textContent = onFoot ? "ON FOOT" : "KM/H";
    const district = actor.x > 430 ? "OCEAN DRIVE" : actor.z > 210 ? "LITTLE HAVANA" : actor.x > 110 ? "VICE POINT" : "SOUTH BEACH";
    document.querySelector("#district").textContent = district;
    document.querySelector("#location").textContent = `${district}  ·  VICE CITY`;
    document.querySelector("#reward").textContent = `$ ${cash.toLocaleString("en-US")}`;
    drawMap();
  }
  function startMission() {
    missionStage = 1;
    setObjective(dropoff, "DROP OFF");
    document.querySelector("#missionTitle").textContent = "목적지로 이동";
    document.querySelector("#missionText").innerHTML = "물건을 목적지까지 배달하세요.<br>목적지 링 안으로 들어가면 보상을 받습니다.";
    showToast("PACKAGE SECURED");
    setWanted(Math.max(1, wanted));
  }
  function completeMission() {
    missionStage = 2;
    cash += 2500;
    showToast("배송 완료 &nbsp; +$2,500");
    setTimeout(() => {
      missionIndex++;
      pickup = new T.Vector3((Math.floor(rand(missionIndex, 2) * 8) - 4) * GRID, 0, (Math.floor(rand(missionIndex, 3) * 8) - 4) * GRID);
      dropoff = new T.Vector3((Math.floor(rand(missionIndex + 8, 4) * 8) - 4) * GRID, 0, (Math.floor(rand(missionIndex + 2, 7) * 8) - 4) * GRID);
      missionStage = 0;
      setObjective(pickup, "PICK UP");
      document.querySelector("#missionLabel").textContent = `SIDE JOB  /  ${String(missionIndex).padStart(2, "0")}`;
      document.querySelector("#missionTitle").textContent = "야간 배송";
      document.querySelector("#missionText").innerHTML = "지도에 표시된 픽업 지점으로 가세요.<br>물건을 받은 뒤 목적지까지 배달하면 됩니다.";
    }, 1800);
  }
  function enterExitVehicle() {
    if (!onFoot && Math.abs(player.speed) < 1.2) {
      onFoot = true;
      player.speed = 0;
      character.position.set(car.position.x + 2.7, 0, car.position.z + 0.6);
      character.rotation.y = player.yaw;
      character.visible = true;
      showToast("차에서 내렸습니다");
    } else if (onFoot && character.position.distanceTo(car.position) < 8) {
      onFoot = false;
      character.visible = false;
      showToast("차량에 탑승했습니다");
    } else if (onFoot) showToast("차량 가까이 가서 F를 누르세요");
    else showToast("정차한 뒤 F를 눌러 내리세요");
  }
  function spawnPolice() {
    const angle = Math.random() * Math.PI * 2;
    const actor = actorPosition();
    const mesh = makeCar("#e7e2d3", true);
    mesh.position.set(actor.x + Math.cos(angle) * 90, 0, actor.z + Math.sin(angle) * 90);
    scene.add(mesh);
    police.push({ mesh });
  }
  function update(dt) {
    if (pressed.has("f")) enterExitVehicle();
    if (pressed.has("e") && missionStage === 0) {
      const actor = actorPosition();
      if (Math.hypot(actor.x - pickup.x, actor.z - pickup.z) < 14) startMission();
      else showToast("픽업 지점 가까이에서 E를 누르세요");
    }
    pressed.clear();
    const up = keys.has("w") || keys.has("arrowup"), down = keys.has("s") || keys.has("arrowdown");
    const left = keys.has("a") || keys.has("arrowleft"), right = keys.has("d") || keys.has("arrowright");
    const steer = (right ? 1 : 0) - (left ? 1 : 0), handbrake = keys.has(" ");
    if (onFoot) {
      const turn = steer * dt * 1.8;
      character.rotation.y -= turn;
      let walk = (up ? 1 : 0) - (down ? 1 : 0);
      if (walk) {
        actorForward.set(0, 0, -walk).applyAxisAngle(new T.Vector3(0, 1, 0), character.rotation.y);
        const nx = character.position.x + actorForward.x * 11 * dt, nz = character.position.z + actorForward.z * 11 * dt;
        if (!isBlocked(nx, nz)) character.position.set(nx, 0, nz);
      }
    } else {
      const maxSpeed = 55;
      if (up) player.speed = Math.min(maxSpeed, player.speed + 25 * dt);
      else if (down) player.speed = Math.max(-17, player.speed - 32 * dt);
      else player.speed *= Math.pow(0.985, dt * 60);
      if (handbrake) player.speed *= Math.pow(0.93, dt * 60);
      if (Math.abs(player.speed) > 0.7) player.yaw -= steer * 1.35 * dt * Math.sign(player.speed) * Math.min(1, 0.35 + Math.abs(player.speed) / 22);
      car.rotation.y = player.yaw;
      actorForward.set(0, 0, -1).applyAxisAngle(new T.Vector3(0, 1, 0), player.yaw);
      const nx = car.position.x + actorForward.x * player.speed * dt;
      const nz = car.position.z + actorForward.z * player.speed * dt;
      if (!isBlocked(nx, nz)) car.position.set(nx, 0, nz);
      else {
        player.speed *= -0.18;
        if (Math.abs(player.speed) > 16) setWanted(wanted + 1);
      }
    }

    const actor = actorPosition();
    if (missionStage === 0 && Math.hypot(actor.x - pickup.x, actor.z - pickup.z) < 10) startMission();
    if (missionStage === 1 && Math.hypot(actor.x - dropoff.x, actor.z - dropoff.z) < 11) completeMission();
    if (wanted > 0 && police.length < Math.min(wanted, 4) && Math.random() < dt * 0.16) spawnPolice();
    for (const p of police) {
      const dx = actor.x - p.mesh.position.x, dz = actor.z - p.mesh.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 4) {
        const yaw = Math.atan2(-dx, -dz);
        p.mesh.rotation.y = yaw;
        p.mesh.position.x += (dx / d) * (9 + wanted * 2) * dt;
        p.mesh.position.z += (dz / d) * (9 + wanted * 2) * dt;
      } else if (!onFoot) player.speed *= 0.86;
    }

    const target = actorPosition();
    const yaw = onFoot ? character.rotation.y : player.yaw;
    desiredCamera.set(0, 7.3, 15.5).applyAxisAngle(new T.Vector3(0, 1, 0), yaw);
    desiredCamera.add(target);
    camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * 4.2));
    cameraTarget.set(target.x, target.y + 1.0, target.z);
    actorForward.set(0, 0, -1).applyAxisAngle(new T.Vector3(0, 1, 0), yaw);
    cameraTarget.addScaledVector(actorForward, 5);
    camera.lookAt(cameraTarget);
    if (objective) {
      objective.rotation.y += dt * 0.65;
      objective.children[0].rotation.z += dt * 0.8;
    }
    updateHUD();
  }
  function animate(time) {
    requestAnimationFrame(animate);
    const dt = Math.min((time - (lastTime || time)) / 1000, 0.04);
    lastTime = time;
    if (started) update(dt);
    renderer.render(scene, camera);
  }
  addEventListener("resize", () => {
    width = innerWidth; height = innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  });
  document.querySelector("#start").addEventListener("click", () => {
    started = true;
    document.querySelector("#intro").classList.add("hide");
    showToast("VICE CITY — 3D 자유 주행 시작");
  });
  window.__NEON_DEBUG = () => ({
    started, onFoot, position: { x: car.position.x, z: car.position.z },
    speed: player.speed, buildings: collision.length, threeVersion: T.REVISION
  });
  requestAnimationFrame(animate);
})();
