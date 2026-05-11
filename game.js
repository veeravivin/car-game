// Euro Truck Simulator - Car Edition
// Main Game Logic

class EuroTruckGame {
    constructor() {
        window.gameInstance = this; // Make game instance globally accessible
        
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.car = null;
        this.roadNetwork = [];
        this.trees = [];
        this.buildings = [];
        this.cityModel = null;
        this.keys = {};
        this.gameStarted = false;
        
        // Car physics
        this.carSpeed = 0;
        this.carRotation = 0;
        this.carPosition = { x: 0, y: 0, z: 0 };
        this.maxSpeed = 150;
        this.acceleration = 0.8;
        this.braking = 1.2;
        this.friction = 0.015;
        this.steeringAngle = 0;
        this.maxSteeringAngle = 0.12;
        this.gear = 'N';
        this.rpm = 0;
        this.fuel = 100;
        this.driftFactor = 0;
        this.isDrifting = false;
        this.selectedCar = 0;
        this.isMultiplayer = false;
        this.player2 = null;
        
        // Nitro boost
        this.nitroAmount = 100;
        this.isNitroActive = false;
        this.nitroMultiplier = 1.5;
        
        // Audio system
        this.audioContext = null;
        this.engineOscillator = null;
        this.engineGain = null;
        this.driftSound = null;
        this.ambientSound = null;
        
        // Garage system
        this.isInGarage = false;
        this.carModifications = {
            bodyColor: null,
            tireColor: 0x1a1a1a,
            exhaustStyle: 'default',
            brakingPerformance: 1.0
        };
        
        // Camera modes
        this.cameraMode = 0;
        this.cameraModes = ['third-person', 'dashboard', 'top-down'];
        
        // Car options
        this.carOptions = [
            { name: 'Sports Car', color: 0xff0000, speed: 150, handling: 0.12, grip: 0.95, acceleration: 0.8, image: 'sportscar.png', model: 'free_1975_porsche_911_930_turbo/scene-optimized.gltf' },
            { name: 'Muscle Car', color: 0x0000ff, speed: 130, handling: 0.10, grip: 0.85, acceleration: 1.0, image: 'muscularcar.png', model: null },
            { name: 'Racing Car', color: 0xffff00, speed: 180, handling: 0.16, grip: 0.98, acceleration: 1.2, image: 'racingcar.png', model: null },
            { name: 'SUV', color: 0x00ff00, speed: 110, handling: 0.08, grip: 0.90, acceleration: 0.6, image: 'suv.png', model: null },
            { name: 'Truck', color: 0xff8800, speed: 100, handling: 0.09, grip: 0.88, acceleration: 0.5, image: 'truck.png', model: null }
        ];
        
        // Initialize
        this.init();
    }
    
    init() {
        this.setupScene();
        this.setupLighting();
        this.createEnvironment();
        this.showCarSelection();
        this.createRoadNetwork();
        this.setupControls();
        this.setupEventListeners();
        this.initAudio();
        this.animate();
        
        // Hide loading screen after initialization
        setTimeout(() => {
            document.getElementById('loading-progress').style.width = '100%';
        }, 500);
    }
    
    setupScene() {
        // Scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x87CEEB);
        this.scene.fog = new THREE.Fog(0x87CEEB, 100, 1000);
        
        // Camera
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
        this.camera.position.set(0, 10, 20);
        
        // Renderer
        this.renderer = new THREE.WebGLRenderer({ 
            canvas: document.getElementById('game-canvas'),
            antialias: true 
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1;
    }
    
    setupLighting() {
        // Ambient light
        const ambientLight = new THREE.AmbientLight(0x404040, 0.5);
        this.scene.add(ambientLight);
        
        // Hemisphere light for sky/ground color
        const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x3d5c3d, 0.6);
        this.scene.add(hemiLight);
        
        // Directional light (sun)
        const sunLight = new THREE.DirectionalLight(0xffffff, 1);
        sunLight.position.set(100, 100, 50);
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.width = 2048;
        sunLight.shadow.mapSize.height = 2048;
        sunLight.shadow.camera.near = 0.5;
        sunLight.shadow.camera.far = 500;
        sunLight.shadow.camera.left = -100;
        sunLight.shadow.camera.right = 100;
        sunLight.shadow.camera.top = 100;
        sunLight.shadow.camera.bottom = -100;
        this.scene.add(sunLight);
    }
    
    createEnvironment() {
        // Ground
        const groundGeometry = new THREE.PlaneGeometry(2000, 2000);
        const groundMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x3d5c3d,
            roughness: 0.9
        });
        const ground = new THREE.Mesh(groundGeometry, groundMaterial);
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        this.scene.add(ground);
        
        // Sky dome
        const skyGeometry = new THREE.SphereGeometry(1000, 32, 32);
        const skyMaterial = new THREE.MeshBasicMaterial({
            color: 0x87CEEB,
            side: THREE.BackSide
        });
        const sky = new THREE.Mesh(skyGeometry, skyMaterial);
        this.scene.add(sky);
        
        // Create clouds
        this.createClouds();
        
        // Create trees
        this.createTrees();
        
        // Load city GLTF model instead of procedural buildings
        this.loadCityModel();
    }
    
    loadCityModel() {
        if (typeof THREE.GLTFLoader === 'undefined') {
            console.error('GLTFLoader not available, falling back to procedural buildings');
            this.createBuildings();
            return;
        }

        try {
            const loadingManager = new THREE.LoadingManager();
            loadingManager.onError = (url) => {
                console.error('Error loading city:', url);
                this.createBuildings();
            };

            const loader = new THREE.GLTFLoader(loadingManager);
            const timeout = setTimeout(() => {
                console.error('City GLTF loading timeout after 20 seconds - falling back to procedural buildings');
                this.createBuildings();
            }, 20000);

            loader.load('city/scene.gltf', (gltf) => {
                clearTimeout(timeout);
                console.log('City GLTF loaded successfully');
                const model = gltf.scene;
                model.scale.set(1, 1, 1);
                model.position.set(0, 0, 0);
                model.traverse((node) => {
                    if (node.isMesh) {
                        node.castShadow = true;
                        node.receiveShadow = true;
                        // Compute bounding box for collision detection
                        const box = new THREE.Box3().setFromObject(node);
                        const size = new THREE.Vector3();
                        box.getSize(size);
                        const center = new THREE.Vector3();
                        box.getCenter(center);
                        // Only add significant meshes for collision (skip tiny details)
                        if (size.x > 2 && size.z > 2) {
                            this.buildings.push({
                                position: center,
                                geometry: {
                                    parameters: {
                                        width: size.x,
                                        depth: size.z
                                    }
                                }
                            });
                        }
                    }
                });
                this.cityModel = model;
                this.scene.add(model);
                console.log('City model added to scene with', this.buildings.length, 'collision meshes');
            }, (progress) => {
                console.log('City loading progress:', (progress.loaded / progress.total * 100).toFixed(1) + '%');
            }, (error) => {
                clearTimeout(timeout);
                console.error('Error loading city GLTF model, falling back to procedural buildings:', error);
                this.createBuildings();
            });
        } catch (e) {
            console.error('Exception during city GLTF loading:', e);
            this.createBuildings();
        }
    }

    createClouds() {
        const cloudGeometry = new THREE.SphereGeometry(20, 16, 16);
        const cloudMaterial = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.8
        });
        
        for (let i = 0; i < 30; i++) {
            const cloud = new THREE.Mesh(cloudGeometry, cloudMaterial);
            cloud.position.set(
                Math.random() * 1000 - 500,
                100 + Math.random() * 50,
                Math.random() * 1000 - 500
            );
            cloud.scale.set(
                1 + Math.random() * 2,
                0.5 + Math.random() * 0.5,
                1 + Math.random() * 2
            );
            this.scene.add(cloud);
        }
    }
    
    createTrees() {
        const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.7, 4, 8);
        const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
        
        const leavesGeometry = new THREE.ConeGeometry(3, 8, 8);
        const leavesMaterial = new THREE.MeshStandardMaterial({ color: 0x228B22 });
        
        for (let i = 0; i < 200; i++) {
            const tree = new THREE.Group();
            
            const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
            trunk.position.y = 2;
            trunk.castShadow = true;
            tree.add(trunk);
            
            const leaves = new THREE.Mesh(leavesGeometry, leavesMaterial);
            leaves.position.y = 6;
            leaves.castShadow = true;
            tree.add(leaves);
            
            // Position trees away from roads
            let x, z;
            const streetSpacing = 180;
            const roadWidth = 30;
            let validPosition = false;
            while (!validPosition) {
                x = Math.random() * 1000 - 500;
                z = Math.random() * 1000 - 500;
                
                // Check if tree is on a road
                let onRoad = false;
                
                // Main roads
                if (Math.abs(x) < roadWidth / 2 || Math.abs(z) < roadWidth / 2) {
                    onRoad = true;
                }
                
                // Grid streets
                for (let i = -5; i <= 5; i++) {
                    if (i !== 0) {
                        if (Math.abs(z - i * streetSpacing) < roadWidth / 2 || 
                            Math.abs(x - i * streetSpacing) < roadWidth / 2) {
                            onRoad = true;
                        }
                    }
                }
                
                if (!onRoad) {
                    validPosition = true;
                }
            }
            
            tree.position.set(x, 0, z);
            tree.scale.set(0.8 + Math.random() * 0.4, 0.8 + Math.random() * 0.4, 0.8 + Math.random() * 0.4);
            this.scene.add(tree);
            this.trees.push(tree);
        }
    }
    
    createBuildings() {
        const buildingColors = [0x808080, 0x696969, 0x778899, 0x708090, 0x606060, 0x505050, 0x404040, 0x555555, 0x666666];
        
        // Create organized city blocks with proper spacing
        const blockSize = 150;
        const roadWidth = 30;
        
        for (let blockX = -4; blockX <= 4; blockX++) {
            for (let blockZ = -4; blockZ <= 4; blockZ++) {
                // Skip center area for main highway
                if (Math.abs(blockX) < 1 && Math.abs(blockZ) < 1) continue;
                
                const blockCenterX = blockX * (blockSize + roadWidth);
                const blockCenterZ = blockZ * (blockSize + roadWidth);
                
                // Determine block type (residential, commercial, industrial)
                const blockType = Math.random();
                
                if (blockType < 0.4) {
                    // Residential - smaller buildings
                    this.createResidentialBlock(blockCenterX, blockCenterZ, blockSize);
                } else if (blockType < 0.7) {
                    // Commercial - medium buildings
                    this.createCommercialBlock(blockCenterX, blockCenterZ, blockSize);
                } else {
                    // Industrial - larger buildings
                    this.createIndustrialBlock(blockCenterX, blockCenterZ, blockSize);
                }
            }
        }
        
        // Downtown skyscrapers in center area
        this.createDowntownArea();
        
        // Add landmarks
        this.createLandmarks();
    }
    
    createResidentialBlock(centerX, centerZ, size) {
        const buildingCount = 6 + Math.floor(Math.random() * 4);
        for (let i = 0; i < buildingCount; i++) {
            const width = 8 + Math.random() * 12;
            const height = 8 + Math.random() * 15;
            const depth = 8 + Math.random() * 12;
            
            const buildingGeometry = new THREE.BoxGeometry(width, height, depth);
            const buildingMaterial = new THREE.MeshStandardMaterial({
                color: 0x8B7355,
                roughness: 0.8
            });
            
            const building = new THREE.Mesh(buildingGeometry, buildingMaterial);
            building.position.set(
                centerX + (Math.random() - 0.5) * (size - 20),
                height / 2,
                centerZ + (Math.random() - 0.5) * (size - 20)
            );
            building.castShadow = true;
            building.receiveShadow = true;
            
            this.addWindowsToBuilding(building, width, height, depth);
            this.scene.add(building);
            this.buildings.push(building);
        }
    }
    
    createCommercialBlock(centerX, centerZ, size) {
        const buildingCount = 4 + Math.floor(Math.random() * 3);
        for (let i = 0; i < buildingCount; i++) {
            const width = 15 + Math.random() * 20;
            const height = 20 + Math.random() * 35;
            const depth = 15 + Math.random() * 20;
            
            const buildingGeometry = new THREE.BoxGeometry(width, height, depth);
            const buildingMaterial = new THREE.MeshStandardMaterial({
                color: 0x708090,
                roughness: 0.6,
                metalness: 0.2
            });
            
            const building = new THREE.Mesh(buildingGeometry, buildingMaterial);
            building.position.set(
                centerX + (Math.random() - 0.5) * (size - 30),
                height / 2,
                centerZ + (Math.random() - 0.5) * (size - 30)
            );
            building.castShadow = true;
            building.receiveShadow = true;
            
            this.addWindowsToBuilding(building, width, height, depth);
            this.scene.add(building);
            this.buildings.push(building);
        }
    }
    
    createIndustrialBlock(centerX, centerZ, size) {
        const buildingCount = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < buildingCount; i++) {
            const width = 25 + Math.random() * 30;
            const height = 15 + Math.random() * 25;
            const depth = 25 + Math.random() * 30;
            
            const buildingGeometry = new THREE.BoxGeometry(width, height, depth);
            const buildingMaterial = new THREE.MeshStandardMaterial({
                color: 0x4a4a4a,
                roughness: 0.9
            });
            
            const building = new THREE.Mesh(buildingGeometry, buildingMaterial);
            building.position.set(
                centerX + (Math.random() - 0.5) * (size - 40),
                height / 2,
                centerZ + (Math.random() - 0.5) * (size - 40)
            );
            building.castShadow = true;
            building.receiveShadow = true;
            
            this.addWindowsToBuilding(building, width, height, depth);
            this.scene.add(building);
            this.buildings.push(building);
        }
    }
    
    createDowntownArea() {
        // Create cluster of skyscrapers
        for (let i = 0; i < 20; i++) {
            const width = 20 + Math.random() * 25;
            const height = 80 + Math.random() * 120;
            const depth = 20 + Math.random() * 25;
            
            const buildingGeometry = new THREE.BoxGeometry(width, height, depth);
            const buildingMaterial = new THREE.MeshStandardMaterial({
                color: 0x3a3a3a,
                roughness: 0.4,
                metalness: 0.4
            });
            
            const building = new THREE.Mesh(buildingGeometry, buildingMaterial);
            building.position.set(
                (Math.random() - 0.5) * 300,
                height / 2,
                (Math.random() - 0.5) * 300
            );
            building.castShadow = true;
            building.receiveShadow = true;
            
            this.addWindowsToBuilding(building, width, height, depth);
            this.scene.add(building);
            this.buildings.push(building);
        }
    }
    
    createLandmarks() {
        // Create a tower landmark
        const towerGeometry = new THREE.CylinderGeometry(8, 12, 150, 8);
        const towerMaterial = new THREE.MeshStandardMaterial({
            color: 0x4169E1,
            roughness: 0.3,
            metalness: 0.5
        });
        const tower = new THREE.Mesh(towerGeometry, towerMaterial);
        tower.position.set(200, 75, 200);
        tower.castShadow = true;
        this.scene.add(tower);
        this.buildings.push(tower);
        
        // Create a stadium
        const stadiumGeometry = new THREE.CylinderGeometry(50, 55, 20, 32);
        const stadiumMaterial = new THREE.MeshStandardMaterial({
            color: 0x8B0000,
            roughness: 0.7
        });
        const stadium = new THREE.Mesh(stadiumGeometry, stadiumMaterial);
        stadium.position.set(-200, 10, -200);
        stadium.castShadow = true;
        this.scene.add(stadium);
        this.buildings.push(stadium);
    }
    
    addWindowsToBuilding(building, width, height, depth) {
        const windowGeometry = new THREE.PlaneGeometry(1.5, 2);
        const windowMaterial = new THREE.MeshStandardMaterial({
            color: 0x87CEEB,
            emissive: 0x87CEEB,
            emissiveIntensity: 0.3
        });
        
        const floors = Math.floor(height / 4);
        const windowsPerFloor = Math.floor(width / 3);
        
        for (let floor = 0; floor < floors; floor++) {
            for (let w = 0; w < windowsPerFloor; w++) {
                const windowMesh = new THREE.Mesh(windowGeometry, windowMaterial);
                windowMesh.position.set(
                    -width/2 + 2 + w * 3,
                    -height/2 + 2 + floor * 4,
                    depth/2 + 0.1
                );
                building.add(windowMesh);
            }
        }
    }
    
    createCar(carIndex = 0, isPlayer2 = false) {
        const carOption = this.carOptions[carIndex];
        
        // Create box geometry car immediately (for immediate visibility)
        this.createBoxCar(carIndex, isPlayer2);
        
        // Then try to load GLTF model and replace the box geometry
        if (carOption.model) {
            console.log('Loading GLTF model from:', carOption.model);
            console.log('THREE object:', typeof THREE);
            console.log('GLTFLoader available:', typeof THREE.GLTFLoader);
            
            if (typeof THREE.GLTFLoader === 'undefined') {
                console.error('GLTFLoader not available, keeping box geometry');
                console.log('Available THREE properties:', Object.keys(THREE));
                return;
            }
            
            try {
                const loadingManager = new THREE.LoadingManager();
                loadingManager.onError = (url) => {
                    console.error('Error loading:', url);
                };
                
                const loader = new THREE.GLTFLoader(loadingManager);
                console.log('GLTFLoader created:', loader);
                
                // Add timeout to detect hanging loads
                const timeout = setTimeout(() => {
                    console.error('GLTF loading timeout after 15 seconds - keeping box geometry');
                    console.error('The model may be too complex or have high-resolution textures');
                    console.error('Consider using gltf-pipeline to optimize the model');
                }, 15000);
                
                loader.load(carOption.model, (gltf) => {
                    clearTimeout(timeout);
                    console.log('GLTF loaded successfully:', gltf);
                    // Remove the box geometry car
                    const existingCar = isPlayer2 ? this.player2.mesh : this.car;
                    if (existingCar) {
                        this.scene.remove(existingCar);
                    }
                    // Replace with GLTF model
                    this.setupGLTFCar(gltf, carOption, isPlayer2);
                }, (progress) => {
                    console.log('Loading progress:', (progress.loaded / progress.total * 100) + '%');
                }, (error) => {
                    clearTimeout(timeout);
                    console.error('Error loading GLTF model, keeping box geometry:', error);
                    console.error('Error details:', error.message, error.stack);
                });
            } catch (e) {
                console.error('Exception during GLTF loading:', e);
            }
        }
    }
    
    setupGLTFCar(gltf, carOption, isPlayer2) {
        console.log('GLTF model loaded successfully');
        const model = gltf.scene;
        model.scale.set(1.5, 1.5, 1.5);
        model.position.y = 0;
        model.traverse((node) => {
            if (node.isMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
            }
        });
        
        // Store wheels from GLTF model for color modification
        const wheels = [];
        model.traverse((node) => {
            if (node.isMesh && (node.name.toLowerCase().includes('wheel') || 
                node.name.toLowerCase().includes('tire') ||
                node.name.toLowerCase().includes('rim'))) {
                wheels.push(node);
            }
        });
        
        console.log('Wheels found:', wheels.length);
        
        // Position car
        if (isPlayer2) {
            model.position.set(10, 0, 0);
            this.player2 = {
                mesh: model,
                wheels: wheels,
                speed: 0,
                rotation: 0,
                position: { x: 10, y: 0, z: 0 },
                steeringAngle: 0,
                gear: 'N',
                rpm: 0,
                fuel: 100,
                driftFactor: 0,
                isDrifting: false
            };
            console.log('Player 2 car created with GLTF model');
        } else {
            model.position.set(0, 0, 0);
            this.car = model;
            this.wheels = wheels;
            console.log('Player 1 car created with GLTF model');
        }
        
        this.scene.add(model);
        console.log('GLTF model added to scene');
        
        // Update car physics based on selection
        this.maxSpeed = carOption.speed;
        this.maxSteeringAngle = carOption.handling;
        this.carGrip = carOption.grip;
        this.carAcceleration = carOption.acceleration;
        
        // Create steering wheel for this car
        this.steeringWheel = null;
    }
    
    createBoxCar(carIndex, isPlayer2) {
        const carOption = this.carOptions[carIndex];
        const car = new THREE.Group();
        
        // Car body
        const bodyGeometry = new THREE.BoxGeometry(2, 1, 4);
        const bodyMaterial = new THREE.MeshStandardMaterial({ 
            color: carOption.color,
            metalness: 0.8,
            roughness: 0.2
        });
        const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
        body.position.y = 0.7;
        body.castShadow = true;
        car.add(body);
        
        // Car interior (for dashboard view)
        this.createCarInterior(car);
        
        // Car roof
        const roofGeometry = new THREE.BoxGeometry(1.8, 0.8, 2);
        const roofMaterial = new THREE.MeshStandardMaterial({ 
            color: this.darkenColor(carOption.color, 0.8),
            metalness: 0.8,
            roughness: 0.2
        });
        const roof = new THREE.Mesh(roofGeometry, roofMaterial);
        roof.position.set(0, 1.5, -0.3);
        roof.castShadow = true;
        car.add(roof);
        
        // Windshield
        const windshieldGeometry = new THREE.PlaneGeometry(1.6, 0.7);
        const windshieldMaterial = new THREE.MeshStandardMaterial({
            color: 0x87CEEB,
            transparent: true,
            opacity: 0.6,
            metalness: 0.9,
            roughness: 0.1
        });
        const windshield = new THREE.Mesh(windshieldGeometry, windshieldMaterial);
        windshield.position.set(0, 1.4, 0.8);
        windshield.rotation.x = -0.3;
        car.add(windshield);
        
        // Rear windshield
        const rearWindshield = new THREE.Mesh(windshieldGeometry, windshieldMaterial);
        rearWindshield.position.set(0, 1.4, -1.4);
        rearWindshield.rotation.x = 0.3;
        car.add(rearWindshield);
        
        // Headlights
        const headlightGeometry = new THREE.BoxGeometry(0.3, 0.2, 0.1);
        const headlightMaterial = new THREE.MeshStandardMaterial({
            color: 0xffff00,
            emissive: 0xffff00,
            emissiveIntensity: 0.5
        });
        
        const leftHeadlight = new THREE.Mesh(headlightGeometry, headlightMaterial);
        leftHeadlight.position.set(-0.6, 0.6, 2);
        car.add(leftHeadlight);
        
        const rightHeadlight = new THREE.Mesh(headlightGeometry, headlightMaterial);
        rightHeadlight.position.set(0.6, 0.6, 2);
        car.add(rightHeadlight);
        
        // Taillights
        const taillightMaterial = new THREE.MeshStandardMaterial({
            color: 0xff0000,
            emissive: 0xff0000,
            emissiveIntensity: 0.5
        });
        
        const leftTaillight = new THREE.Mesh(headlightGeometry, taillightMaterial);
        leftTaillight.position.set(-0.6, 0.6, -2);
        car.add(leftTaillight);
        
        const rightTaillight = new THREE.Mesh(headlightGeometry, taillightMaterial);
        rightTaillight.position.set(0.6, 0.6, -2);
        car.add(rightTaillight);
        
        // Wheels
        const wheelGeometry = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
        const wheelMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x1a1a1a,
            roughness: 0.8
        });
        
        const wheelPositions = [
            { x: -1, y: 0.4, z: 1.2 },
            { x: 1, y: 0.4, z: 1.2 },
            { x: -1, y: 0.4, z: -1.2 },
            { x: 1, y: 0.4, z: -1.2 }
        ];
        
        const wheels = [];
        wheelPositions.forEach(pos => {
            const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
            wheel.position.set(pos.x, pos.y, pos.z);
            wheel.rotation.z = Math.PI / 2;
            wheel.castShadow = true;
            car.add(wheel);
            wheels.push(wheel);
        });
        
        // Position car
        if (isPlayer2) {
            car.position.set(10, 0, 0);
            this.player2 = {
                mesh: car,
                wheels: wheels,
                speed: 0,
                rotation: 0,
                position: { x: 10, y: 0, z: 0 },
                steeringAngle: 0,
                gear: 'N',
                rpm: 0,
                fuel: 100,
                driftFactor: 0,
                isDrifting: false
            };
        } else {
            car.position.set(0, 0, 0);
            this.car = car;
            this.wheels = wheels;
        }
        
        this.scene.add(car);
        
        // Update car physics based on selection
        this.maxSpeed = carOption.speed;
        this.maxSteeringAngle = carOption.handling;
        this.carGrip = carOption.grip;
        this.carAcceleration = carOption.acceleration;
        
        // Create steering wheel for this car
        this.steeringWheel = null;
    }
    
    createCarInterior(car) {
        // Dashboard
        const dashboardGeometry = new THREE.BoxGeometry(1.8, 0.3, 0.8);
        const dashboardMaterial = new THREE.MeshStandardMaterial({
            color: 0x1a1a1a,
            roughness: 0.8
        });
        const dashboard = new THREE.Mesh(dashboardGeometry, dashboardMaterial);
        dashboard.position.set(0, 1.0, 1.2);
        car.add(dashboard);
        
        // Steering wheel
        const wheelGeometry = new THREE.TorusGeometry(0.3, 0.05, 8, 16);
        const wheelMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.6
        });
        this.steeringWheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
        this.steeringWheel.position.set(0, 1.2, 1.5);
        this.steeringWheel.rotation.x = Math.PI / 2;
        car.add(this.steeringWheel);
        
        // Seats
        const seatGeometry = new THREE.BoxGeometry(0.8, 0.5, 0.5);
        const seatMaterial = new THREE.MeshStandardMaterial({
            color: 0x8B4513,
            roughness: 0.9
        });
        
        const driverSeat = new THREE.Mesh(seatGeometry, seatMaterial);
        driverSeat.position.set(-0.5, 0.9, 0.5);
        car.add(driverSeat);
        
        const passengerSeat = new THREE.Mesh(seatGeometry, seatMaterial);
        passengerSeat.position.set(0.5, 0.9, 0.5);
        car.add(passengerSeat);
        
        // Rearview mirror
        const mirrorGeometry = new THREE.PlaneGeometry(0.4, 0.15);
        const mirrorMaterial = new THREE.MeshStandardMaterial({
            color: 0x87CEEB,
            transparent: true,
            opacity: 0.5,
            metalness: 0.9
        });
        const mirror = new THREE.Mesh(mirrorGeometry, mirrorMaterial);
        mirror.position.set(0, 1.6, 0.7);
        mirror.rotation.x = -0.2;
        car.add(mirror);
    }
    
    createRoadNetwork() {
        // Main highway (wider)
        this.createRoad(0, 0, 1200, 30, 0);
        
        // Cross highway
        this.createRoad(0, 0, 30, 1200, Math.PI / 2);
        
        // Grid of city streets with proper spacing
        const streetSpacing = 180;
        for (let i = -5; i <= 5; i++) {
            if (i !== 0) {
                this.createRoad(0, i * streetSpacing, 1200, 20, 0);
                this.createRoad(i * streetSpacing, 0, 20, 1200, Math.PI / 2);
            }
        }
        
        // Diagonal roads for variety
        this.createRoad(0, 0, 600, 18, Math.PI / 4);
        this.createRoad(0, 0, 600, 18, -Math.PI / 4);
        
        // Ring road around city
        this.createRingRoad(450, 25);
        
        // Inner ring road
        this.createRingRoad(250, 20);
        
        // Road markings
        this.createRoadMarkings();
        
        // Add sidewalks
        this.createSidewalks();
    }
    
    createRingRoad(radius, width) {
        const segments = 64;
        for (let i = 0; i < segments; i++) {
            const angle1 = (i / segments) * Math.PI * 2;
            const angle2 = ((i + 1) / segments) * Math.PI * 2;
            
            const x1 = Math.cos(angle1) * radius;
            const z1 = Math.sin(angle1) * radius;
            const x2 = Math.cos(angle2) * radius;
            const z2 = Math.sin(angle2) * radius;
            
            const length = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(z2 - z1, 2));
            const midX = (x1 + x2) / 2;
            const midZ = (z1 + z2) / 2;
            const rotation = Math.atan2(x2 - x1, z2 - z1);
            
            this.createRoad(midX, midZ, length + 2, width, rotation);
        }
    }
    
    createRoad(x, z, length, width, rotation) {
        const roadGeometry = new THREE.PlaneGeometry(length, width);
        const roadMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x333333,
            roughness: 0.9
        });
        const road = new THREE.Mesh(roadGeometry, roadMaterial);
        road.rotation.x = -Math.PI / 2;
        road.rotation.z = rotation;
        road.position.set(x, 0.01, z);
        road.receiveShadow = true;
        this.scene.add(road);
        this.roadNetwork.push(road);
        
        // Road shoulders
        const shoulderGeometry = new THREE.PlaneGeometry(length, 2);
        const shoulderMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x228B22,
            roughness: 0.9
        });
        
        const leftShoulder = new THREE.Mesh(shoulderGeometry, shoulderMaterial);
        leftShoulder.rotation.x = -Math.PI / 2;
        leftShoulder.rotation.z = rotation;
        leftShoulder.position.set(x - Math.cos(rotation) * (width/2 + 1), 0.02, z - Math.sin(rotation) * (width/2 + 1));
        this.scene.add(leftShoulder);
        
        const rightShoulder = new THREE.Mesh(shoulderGeometry, shoulderMaterial);
        rightShoulder.rotation.x = -Math.PI / 2;
        rightShoulder.rotation.z = rotation;
        rightShoulder.position.set(x + Math.cos(rotation) * (width/2 + 1), 0.02, z + Math.sin(rotation) * (width/2 + 1));
        this.scene.add(rightShoulder);
    }
    
    createSidewalks() {
        const sidewalkGeometry = new THREE.PlaneGeometry(1200, 3);
        const sidewalkMaterial = new THREE.MeshStandardMaterial({
            color: 0x808080,
            roughness: 0.9
        });
        
        // Add sidewalks along main roads
        for (let i = -5; i <= 5; i++) {
            const sidewalk1 = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
            sidewalk1.rotation.x = -Math.PI / 2;
            sidewalk1.position.set(0, 0.02, i * 180 + 12);
            this.scene.add(sidewalk1);
            
            const sidewalk2 = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
            sidewalk2.rotation.x = -Math.PI / 2;
            sidewalk2.position.set(0, 0.02, i * 180 - 12);
            this.scene.add(sidewalk2);
            
            const sidewalk3 = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
            sidewalk3.rotation.x = -Math.PI / 2;
            sidewalk3.rotation.z = Math.PI / 2;
            sidewalk3.position.set(i * 180 + 12, 0.02, 0);
            this.scene.add(sidewalk3);
            
            const sidewalk4 = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
            sidewalk4.rotation.x = -Math.PI / 2;
            sidewalk4.rotation.z = Math.PI / 2;
            sidewalk4.position.set(i * 180 - 12, 0.02, 0);
            this.scene.add(sidewalk4);
        }
    }
    
    createRoadMarkings() {
        const markingGeometry = new THREE.PlaneGeometry(5, 0.3);
        const markingMaterial = new THREE.MeshStandardMaterial({ 
            color: 0xffffff,
            emissive: 0xffffff,
            emissiveIntensity: 0.2
        });
        
        // Main road markings
        for (let i = -500; i < 500; i += 15) {
            const marking = new THREE.Mesh(markingGeometry, markingMaterial);
            marking.rotation.x = -Math.PI / 2;
            marking.position.set(i, 0.03, 0);
            this.scene.add(marking);
        }
        
        // Cross road markings
        for (let i = -500; i < 500; i += 15) {
            const marking = new THREE.Mesh(markingGeometry, markingMaterial);
            marking.rotation.x = -Math.PI / 2;
            marking.rotation.z = Math.PI / 2;
            marking.position.set(0, 0.03, i);
            this.scene.add(marking);
        }
        
        // Grid road markings
        for (let i = -5; i <= 5; i++) {
            if (i !== 0) {
                for (let j = -500; j < 500; j += 15) {
                    const marking = new THREE.Mesh(markingGeometry, markingMaterial);
                    marking.rotation.x = -Math.PI / 2;
                    marking.position.set(j, 0.03, i * 180);
                    this.scene.add(marking);
                    
                    const marking2 = new THREE.Mesh(markingGeometry, markingMaterial);
                    marking2.rotation.x = -Math.PI / 2;
                    marking2.rotation.z = Math.PI / 2;
                    marking2.position.set(i * 180, 0.03, j);
                    this.scene.add(marking2);
                }
            }
        }
    }
    
    setupControls() {
        document.addEventListener('keydown', (e) => {
            this.keys[e.key.toLowerCase()] = true;
            this.keys[e.code] = true;
            
            if (e.key.toLowerCase() === 'c') {
                this.cameraMode = (this.cameraMode + 1) % this.cameraModes.length;
            }
            
            if (e.key.toLowerCase() === 'g') {
                this.toggleGarage();
            }
            
            if (e.key.toLowerCase() === 'm') {
                this.toggleMultiplayer();
            }
        });
        
        document.addEventListener('keyup', (e) => {
            this.keys[e.key.toLowerCase()] = false;
            this.keys[e.code] = false;
        });
    }
    
    setupEventListeners() {
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }
    
    updateCarPhysics() {
        // Check if car exists (for async GLTF loading)
        if (!this.car) return;
        
        // Acceleration
        if (this.keys['w'] || this.keys['arrowup']) {
            let accel = this.carAcceleration || this.acceleration;
            if (this.isNitroActive && this.nitroAmount > 0) {
                accel *= this.nitroMultiplier;
                this.nitroAmount -= 0.5;
            }
            this.carSpeed += accel;
            this.gear = this.carSpeed > 0 ? 'D' : 'R';
        }
        
        // Braking/Reverse
        if (this.keys['s'] || this.keys['arrowdown']) {
            if (this.carSpeed > 0) {
                this.carSpeed -= this.braking;
            } else {
                this.carSpeed -= this.acceleration * 0.5;
                this.gear = 'R';
            }
        }
        
        // Handbrake
        if (this.keys[' '] || this.keys['Space']) {
            this.carSpeed *= 0.95;
        }
        
        // Friction (based on car grip)
        const gripFriction = this.carGrip ? (1 - this.friction * this.carGrip) : (1 - this.friction);
        this.carSpeed *= gripFriction;
        
        // Clamp speed
        this.carSpeed = Math.max(-this.maxSpeed / 2, Math.min(this.maxSpeed, this.carSpeed));
        
        // Steering (FIXED - swapped signs)
        if (this.keys['a'] || this.keys['arrowleft']) {
            this.steeringAngle = this.maxSteeringAngle;
        } else if (this.keys['d'] || this.keys['arrowright']) {
            this.steeringAngle = -this.maxSteeringAngle;
        } else {
            this.steeringAngle *= 0.85;
        }
        
        // Nitro boost
        if (this.keys['Control'] || this.keys['control']) {
            if (this.nitroAmount > 0) {
                this.isNitroActive = true;
            }
        } else {
            this.isNitroActive = false;
        }
        
        // Regenerate nitro slowly
        if (!this.isNitroActive && this.nitroAmount < 100) {
            this.nitroAmount += 0.1;
        }
        
        // Drift mechanic
        if (this.keys['Shift'] || this.keys['shift']) {
            if (Math.abs(this.carSpeed) > 15) { // Lowered threshold from 30 to 15
                this.isDrifting = true;
                this.driftFactor = Math.min(this.driftFactor + 0.08, 0.9); // Increased buildup rate and max
            }
        } else {
            this.isDrifting = false;
            this.driftFactor *= 0.9; // Slower decay
        }
        
        // Apply steering based on speed and drift
        if (Math.abs(this.carSpeed) > 0.1) {
            const driftMultiplier = this.isDrifting ? 1.5 : 1.0;
            const gripFactor = this.carGrip || 0.9;
            this.carRotation += this.steeringAngle * (Math.abs(this.carSpeed) / this.maxSpeed) * driftMultiplier * gripFactor;
        }
        
        // Update position with drift sliding
        const velocityX = Math.sin(this.carRotation) * this.carSpeed * 0.1;
        const velocityZ = Math.cos(this.carRotation) * this.carSpeed * 0.1;
        
        // Apply drift momentum (slide sideways when drifting)
        if (this.isDrifting && this.driftFactor > 0.1) {
            const slideAngle = this.carRotation + (this.steeringAngle > 0 ? 0.5 : -0.5) * this.driftFactor;
            this.carPosition.x += (Math.sin(slideAngle) * this.carSpeed * 0.1 * this.driftFactor);
            this.carPosition.z += (Math.cos(slideAngle) * this.carSpeed * 0.1 * this.driftFactor);
        }
        
        this.carPosition.x += velocityX * (1 - this.driftFactor * 0.3);
        this.carPosition.z += velocityZ * (1 - this.driftFactor * 0.3);
        
        // Collision detection
        this.checkCollisions();
        
        // Apply to car mesh
        this.car.position.x = this.carPosition.x;
        this.car.position.z = this.carPosition.z;
        this.car.rotation.y = this.carRotation;
        
        // Add drift smoke effect
        if (this.isDrifting && Math.abs(this.carSpeed) > 15) {
            this.createDriftSmoke();
        }
        
        // Add nitro flame effect
        if (this.isNitroActive && this.nitroAmount > 0) {
            this.createNitroFlame();
        }
        
        // Rotate wheels
        this.wheels.forEach(wheel => {
            wheel.rotation.x += this.carSpeed * 0.05;
        });
        
        // Rotate steering wheel based on steering
        if (this.steeringWheel) {
            this.steeringWheel.rotation.z = this.steeringAngle * 3;
        }
        
        // Update player 2 if multiplayer
        if (this.isMultiplayer && this.player2) {
            this.updatePlayer2Physics();
        }
        
        // Update RPM
        this.rpm = Math.abs(this.carSpeed) * 100;
        
        // Update engine sound
        this.updateEngineSound();
        
        // Update fuel
        if (Math.abs(this.carSpeed) > 0) {
            this.fuel -= 0.001;
        }
    }
    
    updateCamera() {
        // Check if car exists (for async GLTF loading)
        if (!this.car) return;
        
        const carPos = this.car.position;
        const carRot = this.car.rotation.y;
        
        switch (this.cameraModes[this.cameraMode]) {
            case 'third-person':
                const offset = 15;
                const height = 8;
                this.camera.position.x = carPos.x - Math.sin(carRot) * offset;
                this.camera.position.z = carPos.z - Math.cos(carRot) * offset;
                this.camera.position.y = height;
                this.camera.lookAt(carPos.x, 2, carPos.z);
                break;
                
            case 'dashboard':
                this.camera.position.x = carPos.x + Math.sin(carRot) * 0.3;
                this.camera.position.z = carPos.z + Math.cos(carRot) * 0.3;
                this.camera.position.y = 2.0;
                const lookAhead = 15;
                this.camera.lookAt(
                    carPos.x + Math.sin(carRot) * lookAhead,
                    1.5,
                    carPos.z + Math.cos(carRot) * lookAhead
                );
                break;
                
            case 'top-down':
                this.camera.position.x = carPos.x;
                this.camera.position.z = carPos.z;
                this.camera.position.y = 50;
                this.camera.lookAt(carPos.x, 0, carPos.z);
                break;
        }
    }
    
    updateHUD() {
        // Speedometer
        const speed = Math.abs(Math.round(this.carSpeed * 3.6)); // Convert to km/h
        document.querySelector('.speed-value').textContent = speed;
        
        const gaugeAngle = (speed / 200) * 180;
        document.getElementById('gauge-fill').parentElement.style.setProperty('--gauge-angle', gaugeAngle + 'deg');
        
        // Vehicle info
        document.getElementById('gear').textContent = this.gear;
        document.getElementById('rpm').textContent = Math.round(this.rpm);
        document.getElementById('fuel').textContent = Math.round(this.fuel) + '%';
        
        // Drift status
        const driftStatus = document.getElementById('drift-status');
        if (driftStatus) {
            if (this.isDrifting) {
                driftStatus.textContent = 'ACTIVE';
                driftStatus.style.color = '#ff8800';
            } else {
                driftStatus.textContent = 'OFF';
                driftStatus.style.color = '#fff';
            }
        }
        
        // Nitro status
        const nitroStatus = document.getElementById('nitro-status');
        if (nitroStatus) {
            if (this.isNitroActive && this.nitroAmount > 0) {
                nitroStatus.textContent = 'ACTIVE';
                nitroStatus.style.color = '#00ffff';
            } else if (this.nitroAmount < 20) {
                nitroStatus.textContent = 'LOW';
                nitroStatus.style.color = '#ff0000';
            } else {
                nitroStatus.textContent = 'READY';
                nitroStatus.style.color = '#00ff00';
            }
        }
        
        // Nitro bar
        this.updateNitroBar();
        
        // Minimap
        this.updateMinimap();
    }
    
    updateMinimap() {
        const minimapCanvas = document.getElementById('minimap-canvas');
        const ctx = minimapCanvas.getContext('2d');
        minimapCanvas.width = 200;
        minimapCanvas.height = 200;
        
        // Clear
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(0, 0, 200, 200);
        
        // Draw roads
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 3;
        
        // Main road
        ctx.beginPath();
        ctx.moveTo(0, 100);
        ctx.lineTo(200, 100);
        ctx.stroke();
        
        // Cross road
        ctx.beginPath();
        ctx.moveTo(100, 0);
        ctx.lineTo(100, 200);
        ctx.stroke();
        
        // Draw car position
        const carX = 100 + (this.car.position.x / 10);
        const carY = 100 + (this.car.position.z / 10);
        
        ctx.save();
        ctx.translate(carX, carY);
        ctx.rotate(-this.carRotation);
        
        ctx.fillStyle = this.isDrifting ? '#ff8800' : '#ff0000';
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(-3, 5);
        ctx.lineTo(3, 5);
        ctx.closePath();
        ctx.fill();
        
        ctx.restore();
        
        // Draw player 2 if multiplayer
        if (this.isMultiplayer && this.player2) {
            const p2X = 100 + (this.player2.mesh.position.x / 10);
            const p2Y = 100 + (this.player2.mesh.position.z / 10);
            
            ctx.save();
            ctx.translate(p2X, p2Y);
            ctx.rotate(-this.player2.rotation);
            
            ctx.fillStyle = '#00ff00';
            ctx.beginPath();
            ctx.moveTo(0, -5);
            ctx.lineTo(-3, 5);
            ctx.lineTo(3, 5);
            ctx.closePath();
            ctx.fill();
            
            ctx.restore();
        }
    }
    
    updateNitroBar() {
        let nitroBar = document.getElementById('nitro-bar');
        if (!nitroBar) {
            const vehicleInfo = document.getElementById('vehicle-info');
            const nitroHTML = `
                <div class="info-item">
                    <span class="label">Nitro:</span>
                    <span class="value" id="nitro">100%</span>
                </div>
                <div class="nitro-bar-container" style="width: 100%; height: 10px; background: #333; border-radius: 5px; margin-top: 5px; overflow: hidden;">
                    <div id="nitro-bar" style="width: 100%; height: 100%; background: linear-gradient(90deg, #00ffff, #0088ff); transition: width 0.1s;"></div>
                </div>
            `;
            vehicleInfo.insertAdjacentHTML('beforeend', nitroHTML);
            nitroBar = document.getElementById('nitro-bar');
        }
        
        document.getElementById('nitro').textContent = Math.round(this.nitroAmount) + '%';
        nitroBar.style.width = this.nitroAmount + '%';
        
        if (this.isNitroActive) {
            nitroBar.style.background = 'linear-gradient(90deg, #ff00ff, #ff0088)';
        } else {
            nitroBar.style.background = 'linear-gradient(90deg, #00ffff, #0088ff)';
        }
    }
    
    nitroFlames = [];
    
    createNitroFlame() {
        const flameGeometry = new THREE.ConeGeometry(0.3, 1, 8);
        const flameMaterial = new THREE.MeshBasicMaterial({
            color: this.isNitroActive ? 0x00ffff : 0xff8800,
            transparent: true,
            opacity: 0.8
        });
        
        const flame = new THREE.Mesh(flameGeometry, flameMaterial);
        flame.position.set(
            this.car.position.x + (Math.random() - 0.5) * 0.5,
            0.5,
            this.car.position.z - 2.5
        );
        flame.rotation.x = Math.PI / 2;
        flame.userData = {
            life: 0.5,
            velocity: {
                x: (Math.random() - 0.5) * 0.1,
                y: 0.1,
                z: -0.2 - Math.random() * 0.1
            }
        };
        this.scene.add(flame);
        this.nitroFlames.push(flame);
    }
    
    updateNitroFlames() {
        for (let i = this.nitroFlames.length - 1; i >= 0; i--) {
            const flame = this.nitroFlames[i];
            flame.userData.life -= 0.05;
            
            if (flame.userData.life <= 0) {
                this.scene.remove(flame);
                this.nitroFlames.splice(i, 1);
                continue;
            }
            
            flame.position.x += flame.userData.velocity.x;
            flame.position.y += flame.userData.velocity.y;
            flame.position.z += flame.userData.velocity.z;
            flame.material.opacity = flame.userData.life;
            flame.scale.multiplyScalar(0.95);
        }
    }
    
    animate() {
        requestAnimationFrame(() => this.animate());
        
        if (this.gameStarted) {
            this.updateCarPhysics();
            this.updateCamera();
            this.updateHUD();
        }
        
        // Update drift smoke particles
        this.updateDriftSmoke();
        
        // Update collision particles
        this.updateCollisionParticles();
        
        // Update nitro flames
        this.updateNitroFlames();
        
        this.renderer.render(this.scene, this.camera);
    }
    
    initAudio() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            
            // Engine sound
            this.engineOscillator = this.audioContext.createOscillator();
            this.engineGain = this.audioContext.createGain();
            this.engineOscillator.type = 'sawtooth';
            this.engineOscillator.frequency.value = 50;
            this.engineGain.gain.value = 0;
            this.engineOscillator.connect(this.engineGain);
            this.engineGain.connect(this.audioContext.destination);
            this.engineOscillator.start();
            
            // Drift sound
            this.driftSound = this.audioContext.createOscillator();
            const driftGain = this.audioContext.createGain();
            this.driftSound.type = 'sawtooth';
            this.driftSound.frequency.value = 100;
            driftGain.gain.value = 0;
            this.driftSound.connect(driftGain);
            driftGain.connect(this.audioContext.destination);
            this.driftSound.start();
            this.driftGain = driftGain;
            
            // Ambient wind sound
            this.ambientSound = this.audioContext.createOscillator();
            const ambientGain = this.audioContext.createGain();
            this.ambientSound.type = 'sine';
            this.ambientSound.frequency.value = 200;
            ambientGain.gain.value = 0.05;
            this.ambientSound.connect(ambientGain);
            ambientGain.connect(this.audioContext.destination);
            this.ambientSound.start();
            this.ambientGain = ambientGain;
            
        } catch (e) {
            console.log('Audio not supported');
        }
    }
    
    updateEngineSound() {
        if (!this.audioContext) return;
        
        // Engine pitch based on speed
        const baseFreq = 50;
        const speedFactor = Math.abs(this.carSpeed) / this.maxSpeed;
        this.engineOscillator.frequency.value = baseFreq + speedFactor * 150;
        
        // Engine volume based on speed and acceleration
        let volume = 0.1 + speedFactor * 0.2;
        if (this.keys['w'] || this.keys['arrowup']) {
            volume += 0.1;
        }
        this.engineGain.gain.value = Math.min(volume, 0.4);
        
        // Drift sound
        if (this.isDrifting && Math.abs(this.carSpeed) > 20) {
            this.driftGain.gain.value = 0.15;
            this.driftSound.frequency.value = 80 + Math.random() * 40;
        } else {
            this.driftGain.gain.value *= 0.9;
        }
        
        // Ambient wind based on speed
        this.ambientGain.gain.value = 0.05 + speedFactor * 0.1;
    }
    
    darkenColor(color, factor) {
        const r = ((color >> 16) & 255) * factor;
        const g = ((color >> 8) & 255) * factor;
        const b = (color & 255) * factor;
        return (Math.floor(r) << 16) | (Math.floor(g) << 8) | Math.floor(b);
    }
    
    getCarSVG(car) {
        const color = '#' + car.color.toString(16).padStart(6, '0');
        const darkColor = '#' + this.darkenColor(car.color, 0.7).toString(16).padStart(6, '0');
        
        let svg = '';
        
        if (car.name === 'Sports Car') {
            svg = `
                <rect x="15" y="20" width="70" height="18" rx="8" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <rect x="25" y="12" width="35" height="10" rx="4" fill="${darkColor}" stroke="#fff" stroke-width="1"/>
                <rect x="18" y="38" width="14" height="10" rx="3" fill="#222"/>
                <rect x="68" y="38" width="14" height="10" rx="3" fill="#222"/>
                <circle cx="25" cy="43" r="4" fill="#444"/>
                <circle cx="75" cy="43" r="4" fill="#444"/>
                <rect x="15" y="22" width="6" height="3" rx="1" fill="#ffff00"/>
                <rect x="79" y="22" width="6" height="3" rx="1" fill="#ffff00"/>
                <rect x="15" y="32" width="6" height="3" rx="1" fill="#ff0000"/>
                <rect x="79" y="32" width="6" height="3" rx="1" fill="#ff0000"/>
            `;
        } else if (car.name === 'Muscle Car') {
            svg = `
                <rect x="10" y="18" width="80" height="22" rx="4" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <rect x="20" y="10" width="45" height="10" rx="3" fill="${darkColor}" stroke="#fff" stroke-width="1"/>
                <rect x="15" y="40" width="16" height="12" rx="3" fill="#222"/>
                <rect x="69" y="40" width="16" height="12" rx="3" fill="#222"/>
                <circle cx="23" cy="46" r="5" fill="#444"/>
                <circle cx="77" cy="46" r="5" fill="#444"/>
                <rect x="10" y="20" width="8" height="4" rx="1" fill="#ffff00"/>
                <rect x="82" y="20" width="8" height="4" rx="1" fill="#ffff00"/>
                <rect x="10" y="32" width="8" height="4" rx="1" fill="#ff0000"/>
                <rect x="82" y="32" width="8" height="4" rx="1" fill="#ff0000"/>
            `;
        } else if (car.name === 'Racing Car') {
            svg = `
                <path d="M10 25 L15 18 L85 18 L90 25 L90 35 L85 42 L15 42 L10 35 Z" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <rect x="20" y="8" width="40" height="12" rx="2" fill="${darkColor}" stroke="#fff" stroke-width="1"/>
                <rect x="12" y="38" width="12" height="8" rx="2" fill="#222"/>
                <rect x="76" y="38" width="12" height="8" rx="2" fill="#222"/>
                <circle cx="18" cy="42" r="3" fill="#444"/>
                <circle cx="82" cy="42" r="3" fill="#444"/>
                <rect x="10" y="22" width="5" height="3" rx="1" fill="#ffff00"/>
                <rect x="85" y="22" width="5" height="3" rx="1" fill="#ffff00"/>
                <rect x="10" y="30" width="5" height="3" rx="1" fill="#ff0000"/>
                <rect x="85" y="30" width="5" height="3" rx="1" fill="#ff0000"/>
                <rect x="45" y="15" width="10" height="3" rx="1" fill="#000"/>
            `;
        } else if (car.name === 'SUV') {
            svg = `
                <rect x="12" y="15" width="76" height="28" rx="6" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <rect x="18" y="5" width="50" height="12" rx="4" fill="${darkColor}" stroke="#fff" stroke-width="1"/>
                <rect x="15" y="43" width="18" height="12" rx="3" fill="#222"/>
                <rect x="67" y="43" width="18" height="12" rx="3" fill="#222"/>
                <circle cx="24" cy="49" r="5" fill="#444"/>
                <circle cx="76" cy="49" r="5" fill="#444"/>
                <rect x="12" y="18" width="7" height="4" rx="1" fill="#ffff00"/>
                <rect x="81" y="18" width="7" height="4" rx="1" fill="#ffff00"/>
                <rect x="12" y="34" width="7" height="4" rx="1" fill="#ff0000"/>
                <rect x="81" y="34" width="7" height="4" rx="1" fill="#ff0000"/>
            `;
        } else if (car.name === 'Truck') {
            svg = `
                <rect x="8" y="20" width="45" height="25" rx="3" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <rect x="15" y="10" width="30" height="12" rx="3" fill="${darkColor}" stroke="#fff" stroke-width="1"/>
                <rect x="53" y="18" width="40" height="30" rx="2" fill="${darkColor}" stroke="#fff" stroke-width="1.5"/>
                <rect x="10" y="45" width="18" height="12" rx="3" fill="#222"/>
                <rect x="35" y="45" width="18" height="12" rx="3" fill="#222"/>
                <rect x="70" y="45" width="18" height="12" rx="3" fill="#222"/>
                <circle cx="19" cy="51" r="5" fill="#444"/>
                <circle cx="44" cy="51" r="5" fill="#444"/>
                <circle cx="79" cy="51" r="5" fill="#444"/>
                <rect x="8" y="22" width="6" height="4" rx="1" fill="#ffff00"/>
                <rect x="8" y="36" width="6" height="4" rx="1" fill="#ff0000"/>
            `;
        }
        
        return svg;
    }
    
    showCarSelection() {
        // Hide loading screen first
        const loadingScreen = document.getElementById('loading-screen');
        if (loadingScreen) {
            loadingScreen.style.display = 'none';
        }
        
        const selectionHTML = `
            <div id="car-selection" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.9); display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 100;">
                <h1 style="color: #ff6b00; font-size: 48px; margin-bottom: 20px;">SELECT YOUR CAR</h1>
                <div id="car-grid" style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 20px; margin-bottom: 30px;"></div>
                <button id="start-game" style="padding: 15px 40px; font-size: 20px; background: #ff6b00; color: white; border: none; border-radius: 5px; cursor: pointer; margin-bottom: 20px;">START GAME</button>
                <button id="multiplayer-btn" style="padding: 15px 40px; font-size: 20px; background: #00ff00; color: black; border: none; border-radius: 5px; cursor: pointer;">2 PLAYER MODE</button>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', selectionHTML);
        
        const carGrid = document.getElementById('car-grid');
        this.carOptions.forEach((car, index) => {
            const carCard = document.createElement('div');
            carCard.style.cssText = `
                background: rgba(255,255,255,0.1);
                padding: 20px;
                border-radius: 10px;
                cursor: pointer;
                border: 3px solid transparent;
                text-align: center;
                color: white;
            `;
            carCard.innerHTML = `
                <div style="width: 150px; height: 100px; margin: 0 auto 10px; display: flex; align-items: center; justify-content: center;">
                    <img src="${car.image}" alt="${car.name}" style="max-width: 100%; max-height: 100%; object-fit: contain;">
                </div>
                <h3>${car.name}</h3>
                <p>Speed: ${car.speed}</p>
                <p>Handling: ${car.handling}</p>
                <p>Grip: ${Math.round(car.grip * 100)}%</p>
            `;
            carCard.addEventListener('click', () => {
                document.querySelectorAll('#car-grid > div').forEach(c => c.style.borderColor = 'transparent');
                carCard.style.borderColor = '#ff6b00';
                this.selectedCar = index;
            });
            carGrid.appendChild(carCard);
        });
        
        // Use setTimeout to ensure DOM is ready
        setTimeout(() => {
            const startButton = document.getElementById('start-game');
            const multiplayerButton = document.getElementById('multiplayer-btn');
            
            if (startButton) {
                startButton.addEventListener('click', (e) => {
                    console.log('Start button clicked');
                    e.preventDefault();
                    e.stopPropagation();
                    this.createCar(this.selectedCar);
                    this.gameStarted = true;
                    document.getElementById('car-selection').remove();
                    // Open garage after car selection
                    this.toggleGarage();
                });
            }
            
            if (multiplayerButton) {
                multiplayerButton.addEventListener('click', (e) => {
                    console.log('Multiplayer button clicked');
                    e.preventDefault();
                    e.stopPropagation();
                    this.createCar(this.selectedCar);
                    this.createCar(this.selectedCar, true);
                    this.isMultiplayer = true;
                    this.gameStarted = true;
                    document.getElementById('car-selection').remove();
                    // Open garage after car selection
                    this.toggleGarage();
                });
            }
        }, 100);
    }
    
    toggleMultiplayer() {
        if (!this.isMultiplayer) {
            this.isMultiplayer = true;
            if (!this.player2) {
                this.createCar(this.selectedCar, true);
            }
        } else {
            this.isMultiplayer = false;
            if (this.player2) {
                this.scene.remove(this.player2.mesh);
                this.player2 = null;
            }
        }
    }
    
    toggleGarage() {
        this.isInGarage = !this.isInGarage;
        
        if (this.isInGarage) {
            this.showGarageUI();
        } else {
            const garageUI = document.getElementById('garage-ui');
            if (garageUI) {
                garageUI.remove();
            }
        }
    }
    
    showGarageUI() {
        const carName = this.carOptions[this.selectedCar].name;
        const garageHTML = `
            <div id="garage-ui" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.95); display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 200;">
                <h1 style="color: #ff6b00; font-size: 48px; margin-bottom: 20px;">GARAGE</h1>
                <h2 style="color: #fff; font-size: 24px; margin-bottom: 30px;">${carName}</h2>
                
                <div style="display: flex; gap: 40px; align-items: flex-start; max-width: 1200px; width: 90%;">
                    <!-- Car Preview (Left Side) -->
                    <div style="flex: 1; background: rgba(255,255,255,0.05); padding: 30px; border-radius: 15px; min-width: 400px;">
                        <div id="garage-car-preview" style="width: 100%; height: 300px; background: rgba(0,0,0,0.5); border-radius: 10px; position: relative; overflow: hidden;">
                            <!-- 3D car model will be rendered here -->
                        </div>
                        <div style="margin-top: 20px; text-align: center;">
                            <p style="color: #888; font-size: 14px;">Car Preview (Live 3D Model)</p>
                        </div>
                    </div>
                    
                    <!-- Modification Options (Right Side) -->
                    <div style="flex: 1; background: rgba(255,255,255,0.1); padding: 30px; border-radius: 15px; max-width: 500px;">
                        <h2 style="color: #fff; margin-bottom: 20px;">Body Color</h2>
                        <div style="display: flex; gap: 10px; margin-bottom: 30px; flex-wrap: wrap;">
                            <button onclick="window.gameInstance.changeBodyColor(0xff0000)" style="width: 50px; height: 50px; background: #ff0000; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0x0000ff)" style="width: 50px; height: 50px; background: #0000ff; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0x00ff00)" style="width: 50px; height: 50px; background: #00ff00; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0xffff00)" style="width: 50px; height: 50px; background: #ffff00; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0xff00ff)" style="width: 50px; height: 50px; background: #ff00ff; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0x00ffff)" style="width: 50px; height: 50px; background: #00ffff; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0xffffff)" style="width: 50px; height: 50px; background: #ffffff; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0x000000)" style="width: 50px; height: 50px; background: #000000; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0xff8800)" style="width: 50px; height: 50px; background: #ff8800; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeBodyColor(0x8B4513)" style="width: 50px; height: 50px; background: #8B4513; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                        </div>
                        
                        <h2 style="color: #fff; margin-bottom: 20px;">Tire Color</h2>
                        <div style="display: flex; gap: 10px; margin-bottom: 30px; flex-wrap: wrap;">
                            <button onclick="window.gameInstance.changeTireColor(0x1a1a1a)" style="width: 50px; height: 50px; background: #1a1a1a; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeTireColor(0xff0000)" style="width: 50px; height: 50px; background: #ff0000; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeTireColor(0x00ff00)" style="width: 50px; height: 50px; background: #00ff00; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeTireColor(0x0000ff)" style="width: 50px; height: 50px; background: #0000ff; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                            <button onclick="window.gameInstance.changeTireColor(0xffff00)" style="width: 50px; height: 50px; background: #ffff00; border: 3px solid #fff; border-radius: 50%; cursor: pointer;"></button>
                        </div>
                        
                        <h2 style="color: #fff; margin-bottom: 20px;">Exhaust Style</h2>
                        <div style="display: flex; gap: 10px; margin-bottom: 30px;">
                            <button onclick="window.gameInstance.changeExhaustStyle('default')" style="padding: 10px 20px; background: #444; color: white; border: 2px solid #666; border-radius: 5px; cursor: pointer;">Default</button>
                            <button onclick="window.gameInstance.changeExhaustStyle('flame')" style="padding: 10px 20px; background: #ff6600; color: white; border: 2px solid #ff8800; border-radius: 5px; cursor: pointer;">Flame</button>
                            <button onclick="window.gameInstance.changeExhaustStyle('smoke')" style="padding: 10px 20px; background: #666; color: white; border: 2px solid #888; border-radius: 5px; cursor: pointer;">Smoke</button>
                        </div>
                        
                        <h2 style="color: #fff; margin-bottom: 20px;">Braking Performance</h2>
                        <div style="display: flex; gap: 10px; margin-bottom: 30px;">
                            <button onclick="window.gameInstance.changeBraking(0.8)" style="padding: 10px 20px; background: #ff4444; color: white; border: 2px solid #ff6666; border-radius: 5px; cursor: pointer;">Weak</button>
                            <button onclick="window.gameInstance.changeBraking(1.0)" style="padding: 10px 20px; background: #44ff44; color: white; border: 2px solid #66ff66; border-radius: 5px; cursor: pointer;">Normal</button>
                            <button onclick="window.gameInstance.changeBraking(1.5)" style="padding: 10px 20px; background: #4444ff; color: white; border: 2px solid #6666ff; border-radius: 5px; cursor: pointer;">Strong</button>
                        </div>
                    </div>
                </div>
                
                <button onclick="window.gameInstance.toggleGarage()" style="width: 200px; padding: 15px; font-size: 20px; background: #ff6b00; color: white; border: none; border-radius: 5px; cursor: pointer; margin-top: 30px;">CLOSE GARAGE (G)</button>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', garageHTML);
        
        // Create a separate scene and renderer for the garage preview
        this.createGaragePreview();
    }
    
    createGaragePreview() {
        const previewContainer = document.getElementById('garage-car-preview');
        if (!previewContainer || !this.car) return;
        
        // Create a new renderer for the garage preview
        const garageRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        garageRenderer.setSize(previewContainer.clientWidth, previewContainer.clientHeight);
        garageRenderer.setClearColor(0x000000, 0);
        previewContainer.appendChild(garageRenderer.domElement);
        
        // Create a new scene for the garage preview
        const garageScene = new THREE.Scene();
        
        // Clone the car for the preview
        const garageCar = this.car.clone();
        garageScene.add(garageCar);
        
        // Add lights
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        garageScene.add(ambientLight);
        
        const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
        directionalLight.position.set(5, 10, 5);
        garageScene.add(directionalLight);
        
        // Set up camera
        const garageCamera = new THREE.PerspectiveCamera(50, previewContainer.clientWidth / previewContainer.clientHeight, 0.1, 1000);
        garageCamera.position.set(5, 3, 5);
        garageCamera.lookAt(garageCar.position);
        
        // Store references
        this.garageRenderer = garageRenderer;
        this.garageScene = garageScene;
        this.garageCamera = garageCamera;
        this.garageCar = garageCar;
        
        // Animation loop for garage preview
        const animateGarage = () => {
            if (!this.isInGarage) {
                garageRenderer.dispose();
                previewContainer.innerHTML = '';
                return;
            }
            
            garageCar.rotation.y += 0.01;
            garageRenderer.render(garageScene, garageCamera);
            requestAnimationFrame(animateGarage);
        };
        animateGarage();
    }
    
    changeBodyColor(color) {
        this.carModifications.bodyColor = color;
        this.applyCarModifications();
        this.applyGarageModifications();
    }
    
    changeTireColor(color) {
        this.carModifications.tireColor = color;
        this.applyCarModifications();
        this.applyGarageModifications();
    }
    
    changeExhaustStyle(style) {
        this.carModifications.exhaustStyle = style;
        this.applyCarModifications();
    }
    
    changeBraking(performance) {
        this.carModifications.brakingPerformance = performance;
        this.applyCarModifications();
    }
    
    applyGarageModifications() {
        if (!this.garageCar) return;
        
        // Apply body color to garage preview car
        this.garageCar.children.forEach(child => {
            if (child.geometry && child.geometry.type === 'BoxGeometry' && child.position.y > 0.5) {
                child.material.color.setHex(this.carModifications.bodyColor || this.carOptions[this.selectedCar].color);
            }
        });
        
        // Apply tire color to garage preview car
        this.garageCar.children.forEach(child => {
            if (child.geometry && child.geometry.type === 'CylinderGeometry') {
                child.material.color.setHex(this.carModifications.tireColor);
            }
        });
    }
    
    applyCarModifications() {
        if (!this.car) return;
        
        // Apply body color - find the body mesh
        this.car.children.forEach(child => {
            if (child.geometry && child.geometry.type === 'BoxGeometry' && child.position.y > 0.5) {
                child.material.color.setHex(this.carModifications.bodyColor || this.carOptions[this.selectedCar].color);
            }
        });
        
        // Apply tire color
        if (this.wheels && this.wheels.length > 0) {
            this.wheels.forEach(wheel => {
                wheel.material.color.setHex(this.carModifications.tireColor);
            });
        }
        
        // Apply braking performance
        this.braking = 0.8 * this.carModifications.brakingPerformance;
        
        console.log('Modifications applied:', this.carModifications);
    }
    
    updatePlayer2Physics() {
        const p2 = this.player2;
        
        // Player 2 controls (IJKL)
        if (this.keys['i']) {
            p2.speed += this.acceleration;
            p2.gear = p2.speed > 0 ? 'D' : 'R';
        }
        
        if (this.keys['k']) {
            if (p2.speed > 0) {
                p2.speed -= this.braking;
            } else {
                p2.speed -= this.acceleration * 0.5;
                p2.gear = 'R';
            }
        }
        
        if (this.keys['j']) {
            p2.steeringAngle = this.maxSteeringAngle;
        } else if (this.keys['l']) {
            p2.steeringAngle = -this.maxSteeringAngle;
        } else {
            p2.steeringAngle *= 0.85;
        }
        
        // Drift for player 2
        if (this.keys['u']) {
            if (Math.abs(p2.speed) > 15) { // Lowered threshold from 30 to 15
                p2.isDrifting = true;
                p2.driftFactor = Math.min(p2.driftFactor + 0.08, 0.9); // Increased buildup rate and max
            }
        } else {
            p2.isDrifting = false;
            p2.driftFactor *= 0.9; // Slower decay
        }
        
        // Friction
        p2.speed *= (1 - this.friction);
        p2.speed = Math.max(-this.maxSpeed / 2, Math.min(this.maxSpeed, p2.speed));
        
        // Apply steering
        if (Math.abs(p2.speed) > 0.1) {
            const driftMultiplier = p2.isDrifting ? 1.5 : 1.0;
            p2.rotation += p2.steeringAngle * (Math.abs(p2.speed) / this.maxSpeed) * driftMultiplier;
        }
        
        // Update position
        const velocityX = Math.sin(p2.rotation) * p2.speed * 0.1;
        const velocityZ = Math.cos(p2.rotation) * p2.speed * 0.1;
        
        if (p2.isDrifting && p2.driftFactor > 0.1) {
            const slideAngle = p2.rotation + (p2.steeringAngle > 0 ? 0.5 : -0.5) * p2.driftFactor;
            p2.position.x += (Math.sin(slideAngle) * p2.speed * 0.1 * p2.driftFactor);
            p2.position.z += (Math.cos(slideAngle) * p2.speed * 0.1 * p2.driftFactor);
        }
        
        p2.position.x += velocityX * (1 - p2.driftFactor * 0.3);
        p2.position.z += velocityZ * (1 - p2.driftFactor * 0.3);
        
        // Collision detection for player 2
        this.checkCollisions(p2);
        
        // Apply to mesh
        p2.mesh.position.x = p2.position.x;
        p2.mesh.position.z = p2.position.z;
        p2.mesh.rotation.y = p2.rotation;
        
        // Rotate wheels
        p2.wheels.forEach(wheel => {
            wheel.rotation.x += p2.speed * 0.05;
        });
        
        // Drift smoke for player 2
        if (p2.isDrifting && Math.abs(p2.speed) > 20) {
            this.createDriftSmoke(p2.mesh.position);
        }
    }
    
    checkCollisions(player = null) {
        const car = player ? player : this;
        const carPos = player ? player.position : this.carPosition;
        const carSpeed = player ? player.speed : this.carSpeed;
        
        // Check building collisions
        this.buildings.forEach(building => {
            const bPos = building.position;
            const bWidth = building.geometry.parameters.width / 2 + 1; // Reduced from +2 to +1
            const bDepth = building.geometry.parameters.depth / 2 + 1; // Reduced from +2 to +1
            
            if (Math.abs(carPos.x - bPos.x) < bWidth && Math.abs(carPos.z - bPos.z) < bDepth) {
                // Collision detected - bounce back
                const bounceForce = 0.5;
                if (player) {
                    player.speed *= -bounceForce;
                    player.position.x -= Math.sin(player.rotation) * 2;
                    player.position.z -= Math.cos(player.rotation) * 2;
                } else {
                    this.carSpeed *= -bounceForce;
                    this.carPosition.x -= Math.sin(this.carRotation) * 2;
                    this.carPosition.z -= Math.cos(this.carRotation) * 2;
                }
                this.createCollisionEffect(carPos);
            }
        });
        
        // Check tree collisions
        this.trees.forEach(tree => {
            const tPos = tree.position;
            const treeRadius = 2;
            
            const dist = Math.sqrt(Math.pow(carPos.x - tPos.x, 2) + Math.pow(carPos.z - tPos.z, 2));
            if (dist < treeRadius) {
                const bounceForce = 0.3;
                if (player) {
                    player.speed *= -bounceForce;
                    const angle = Math.atan2(carPos.z - tPos.z, carPos.x - tPos.x);
                    player.position.x += Math.cos(angle) * 2;
                    player.position.z += Math.sin(angle) * 2;
                } else {
                    this.carSpeed *= -bounceForce;
                    const angle = Math.atan2(carPos.z - tPos.z, carPos.x - tPos.x);
                    this.carPosition.x += Math.cos(angle) * 2;
                    this.carPosition.z += Math.sin(angle) * 2;
                }
                this.createCollisionEffect(carPos);
            }
        });
        
        // Boundary collision
        const boundary = 400;
        if (Math.abs(carPos.x) > boundary || Math.abs(carPos.z) > boundary) {
            if (player) {
                player.speed *= -0.5;
                player.position.x = Math.max(-boundary, Math.min(boundary, player.position.x));
                player.position.z = Math.max(-boundary, Math.min(boundary, player.position.z));
            } else {
                this.carSpeed *= -0.5;
                this.carPosition.x = Math.max(-boundary, Math.min(boundary, this.carPosition.x));
                this.carPosition.z = Math.max(-boundary, Math.min(boundary, this.carPosition.z));
            }
        }
    }
    
    collisionParticles = [];
    
    createCollisionEffect(position) {
        for (let i = 0; i < 10; i++) {
            const particleGeometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
            const particleMaterial = new THREE.MeshBasicMaterial({
                color: 0xffff00,
                transparent: true,
                opacity: 1
            });
            const particle = new THREE.Mesh(particleGeometry, particleMaterial);
            particle.position.set(
                position.x + (Math.random() - 0.5) * 2,
                0.5 + Math.random(),
                position.z + (Math.random() - 0.5) * 2
            );
            particle.userData = {
                life: 1.0,
                velocity: {
                    x: (Math.random() - 0.5) * 0.3,
                    y: Math.random() * 0.2,
                    z: (Math.random() - 0.5) * 0.3
                }
            };
            this.scene.add(particle);
            this.collisionParticles.push(particle);
        }
    }
    
    updateCollisionParticles() {
        for (let i = this.collisionParticles.length - 1; i >= 0; i--) {
            const particle = this.collisionParticles[i];
            particle.userData.life -= 0.03;
            
            if (particle.userData.life <= 0) {
                this.scene.remove(particle);
                this.collisionParticles.splice(i, 1);
                continue;
            }
            
            particle.position.x += particle.userData.velocity.x;
            particle.position.y += particle.userData.velocity.y;
            particle.position.z += particle.userData.velocity.z;
            particle.userData.velocity.y -= 0.01;
            particle.material.opacity = particle.userData.life;
        }
    }
    
    driftSmokeParticles = [];
    
    createDriftSmoke(position = null) {
        const pos = position || this.car.position;
        const smokeGeometry = new THREE.SphereGeometry(0.5, 8, 8);
        const smokeMaterial = new THREE.MeshBasicMaterial({
            color: 0x888888,
            transparent: true,
            opacity: 0.6
        });
        
        for (let i = 0; i < 3; i++) {
            const smoke = new THREE.Mesh(smokeGeometry, smokeMaterial.clone());
            smoke.position.set(
                pos.x + (Math.random() - 0.5) * 2,
                0.3,
                pos.z + (Math.random() - 0.5) * 2
            );
            smoke.userData = {
                life: 1.0,
                velocity: {
                    x: (Math.random() - 0.5) * 0.1,
                    y: 0.05 + Math.random() * 0.05,
                    z: (Math.random() - 0.5) * 0.1
                }
            };
            this.scene.add(smoke);
            this.driftSmokeParticles.push(smoke);
        }
    }
    
    updateDriftSmoke() {
        for (let i = this.driftSmokeParticles.length - 1; i >= 0; i--) {
            const smoke = this.driftSmokeParticles[i];
            smoke.userData.life -= 0.02;
            
            if (smoke.userData.life <= 0) {
                this.scene.remove(smoke);
                this.driftSmokeParticles.splice(i, 1);
                continue;
            }
            
            smoke.position.x += smoke.userData.velocity.x;
            smoke.position.y += smoke.userData.velocity.y;
            smoke.position.z += smoke.userData.velocity.z;
            smoke.material.opacity = smoke.userData.life * 0.6;
            smoke.scale.multiplyScalar(1.02);
        }
    }
}

// Start the game when page loads
window.addEventListener('load', () => {
    const game = new EuroTruckGame();
    
    // Loading animation
    let progress = 0;
    const loadingInterval = setInterval(() => {
        progress += 10;
        document.getElementById('loading-progress').style.width = progress + '%';
        if (progress >= 100) {
            clearInterval(loadingInterval);
        }
    }, 200);
});
