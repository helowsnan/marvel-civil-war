
import React, { useState, useRef, useEffect } from 'react';
import MenuScreen from './components/MenuScreen';
import { CANVAS_WIDTH, CANVAS_HEIGHT, CONTROLS_P1, CONTROLS_P2, COLORS, HEROES } from './constants';
import { HeroData, PlayerState, Projectile, VisualEffect, Decoy, Alien } from './types';

// --- PHYSICS CONSTANTS ---
const GRAVITY = 0.6;
const GROUND_Y_DEFAULT = CANVAS_HEIGHT - 60; // Standard floor
const RIVER_Y = CANVAS_HEIGHT - 20; // Lower river floor
const JUMP_FORCE = -15;
const FRICTION = 0.85; // Horizontal damping
const BASIC_ATTACK_DELAY = 250; // ms between hits
const COMBO_TIMEOUT = 1200; // ms before combo resets

// --- MAP CONSTANTS ---
const MOON_DAMAGE = 80;
const MOON_SIZE = 250;
const MOON_REPEAT_INTERVAL = 30000; // 30 seconds

const ALIEN_HP = 50;
const ALIEN_DMG = 10;
const ALIEN_SPAWN_INTERVAL = 20000; // 20 seconds

// --- GAME LOGIC HELPER TYPES ---
interface GameState {
  players: PlayerState[];
  projectiles: Projectile[];
  decoys: Decoy[];
  effects: VisualEffect[];
  aliens: Alien[]; // New for Wakanda
  gameOver: boolean;
  winner: string | null;
  lastFrameTime: number;
  isVsAi: boolean;
  currentMap: 'TITAN' | 'WAKANDA';
  
  // Map Specific State
  hasLowHpEventStarted: boolean;
  nextMoonTime: number;
  nextAlienSpawnTime: number;
}

const App: React.FC = () => {
  const [mode, setMode] = useState<'MENU' | 'GAME'>('MENU');
  const [winnerMessage, setWinnerMessage] = useState<string | null>(null);

  // --- REFS FOR GAME LOOP ---
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(0);
  const keysPressed = useRef<Set<string>>(new Set());
  const justPressed = useRef<Set<string>>(new Set());
  
  // AI REFS
  const aiKeysPressed = useRef<Set<string>>(new Set());
  const aiJustPressed = useRef<Set<string>>(new Set());
  const lastAiThinkTime = useRef<number>(0);

  const gameState = useRef<GameState>({
    players: [],
    projectiles: [],
    decoys: [],
    effects: [],
    aliens: [],
    gameOver: false,
    winner: null,
    lastFrameTime: 0,
    isVsAi: false,
    currentMap: 'TITAN',
    hasLowHpEventStarted: false,
    nextMoonTime: 0,
    nextAlienSpawnTime: 0
  });

  // --- INPUT HANDLING ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(e.code)) {
        e.preventDefault();
      }
      if (!keysPressed.current.has(e.code)) {
        justPressed.current.add(e.code);
      }
      keysPressed.current.add(e.code);
    };
    const handleKeyUp = (e: KeyboardEvent) => keysPressed.current.delete(e.code);
    
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // --- GAME START ---
  const startGame = (p1Hero: HeroData, p2Hero: HeroData, isVsAi: boolean, mapId: 'TITAN' | 'WAKANDA') => {
    gameState.current = {
      players: [
        createPlayer(1, p1Hero, 100, GROUND_Y_DEFAULT - 70, false),
        createPlayer(2, p2Hero, 850, GROUND_Y_DEFAULT - 70, true)
      ],
      projectiles: [],
      decoys: [],
      effects: [],
      aliens: [],
      gameOver: false,
      winner: null,
      lastFrameTime: performance.now(),
      isVsAi: isVsAi,
      currentMap: mapId,
      hasLowHpEventStarted: false,
      nextMoonTime: 0,
      nextAlienSpawnTime: performance.now() + 5000 // First spawn 5s in, then 20s
    };
    aiKeysPressed.current.clear();
    aiJustPressed.current.clear();
    setWinnerMessage(null);
    setMode('GAME');
  };

  const createPlayer = (id: number, hero: HeroData, x: number, y: number, facingLeft: boolean): PlayerState => ({
    id,
    heroId: hero.id,
    x, y,
    vx: 0, vy: 0, isGrounded: false,
    width: 50, height: 70,
    health: hero.health,
    maxHealth: hero.health,
    speed: hero.speed,
    baseSpeed: hero.speed,
    color: hero.color,
    baseColor: hero.color,
    facingLeft,
    lastS1: 0,
    lastS2: 0,
    stunnedUntil: 0,
    flyingUntil: 0,
    grabbedBy: null,
    grabReleaseTime: 0,
    isSuperJumping: false,
    swingAnchor: null,
    comboCount: 0,
    lastBasicAttack: 0,
    lastRegenTick: 0,
    buffEndTime: 0,
    damageMultiplier: 1,
    speedMultiplier: 1,
    invisibleUntil: 0,
    poisonedUntil: 0,
    poisonStacks: 0,
    poisonDamageAcc: 0,
    lastDodgePress: 0,
    castingSkill: null,
    castEndTime: 0
  });

  // --- AI LOGIC ---
  const updateAI = (ai: PlayerState, opponent: PlayerState, time: number) => {
      const distX = opponent.x - ai.x;
      const distY = opponent.y - ai.y;
      const absDistX = Math.abs(distX);
      const newKeys = new Set<string>();

      // Basic Movement
      if (Math.abs(distX) > 60) {
          if (distX > 0) newKeys.add('ArrowRight');
          else newKeys.add('ArrowLeft');
      }

      // Avoid Wakanda River if possible (unless chasing)
      if (gameState.current.currentMap === 'WAKANDA') {
          const inRiver = ai.x > 350 && ai.x < 650;
          if (inRiver && ai.isGrounded) newKeys.add('ArrowUp'); // Jump out of water
      }

      if (opponent.y < ai.y - 100 || (Math.random() < 0.02 && ai.isGrounded)) {
          newKeys.add('ArrowUp');
      }
      
      if (ai.heroId === 'IRON_MAN' && time > ai.stunnedUntil) {
           if (ai.y > GROUND_Y_DEFAULT - 150) newKeys.add('ArrowUp'); 
           if (ai.y < 100) newKeys.add('ArrowDown');
      }

      if (absDistX < 120 && Math.abs(distY) < 100) {
          if (time - ai.lastBasicAttack > 250 + Math.random() * 200) {
              newKeys.add('Semicolon');
          }
      }

      const heroData = getHeroData(ai.heroId);
      if (time - ai.lastS1 > heroData.s1_cd) {
          let shouldCast = false;
          if (Math.random() < 0.05) {
             if (ai.heroId === 'THOR' || ai.heroId === 'IRON_MAN') shouldCast = true; 
             else if (absDistX < 150) shouldCast = true; 
          }
          if (shouldCast) newKeys.add('Enter');
      }

      if (time - ai.lastS2 > heroData.s2_cd && Math.random() < 0.01) {
          newKeys.add('Quote');
      }

      if (absDistX < 150 && ((opponent.facingLeft && opponent.x > ai.x) || (!opponent.facingLeft && opponent.x < ai.x))) {
          if (Math.random() < 0.05) newKeys.add('Period');
      }

      if (ai.heroId === 'ROCKY' && (ai.stunnedUntil > time || ai.grabbedBy !== null) && time - ai.lastS2 > heroData.s2_cd) {
          newKeys.add('Quote');
      }

      newKeys.forEach(k => {
          if (!aiKeysPressed.current.has(k)) {
              aiJustPressed.current.add(k);
          }
      });
      aiKeysPressed.current = newKeys;
  };

  // --- CENTRAL DAMAGE HANDLER ---
  const applyDamage = (target: PlayerState | Alien, amount: number, sourceId: number | null, attackType: string | null, state: GameState) => {
      // Check if target is Player
      const isPlayer = 'heroId' in target;
      
      if (isPlayer) {
          const p = target as PlayerState;
          
          // SPIDER-MAN DODGE CHECK
          const DODGE_WINDOW = 400; 
          if (p.heroId === 'SPIDER_MAN' && (state.lastFrameTime - p.lastDodgePress < DODGE_WINDOW)) {
             state.effects.push({
                 id: Math.random().toString(),
                 x: p.x, y: p.y - 30,
                 type: 'dodge_text',
                 startTime: state.lastFrameTime,
                 duration: 500
             });
             p.grabbedBy = null;
             p.stunnedUntil = 0;
             p.poisonedUntil = 0;
             p.poisonStacks = 0;
             p.lastDodgePress = 0; 
             return 0; 
          }
      }

      let finalDamage = amount;

      if (isPlayer) {
          const p = target as PlayerState;
          
          // WAKANDA SHIELD: 20% Reduction for all
          if (state.currentMap === 'WAKANDA') {
              finalDamage *= 0.8;
          }

          // THOR PASSIVE: Electronic Shield
          if (p.heroId === 'THOR' && p.health > p.maxHealth / 2) {
              finalDamage = Math.ceil(finalDamage * 0.7); 
              state.effects.push({
                 id: Math.random().toString(),
                 x: p.x + p.width/2,
                 y: p.y + p.height/2,
                 type: 'shield_break',
                 startTime: state.lastFrameTime,
                 duration: 200
              });
          }
      }

      if (sourceId && isPlayer) { // Buffs from attacker
          const attacker = state.players.find(p => p.id === sourceId);
          if (attacker) {
              if (attacker.damageMultiplier > 1) {
                  finalDamage *= attacker.damageMultiplier;
              }
              if (attacker.heroId === 'IRON_MAN') {
                  finalDamage *= 2.4; // 20% increase from previous 2x
              }
          }
      }

      if (isPlayer) {
          (target as PlayerState).health -= finalDamage;
      } else {
          (target as Alien).hp -= finalDamage;
      }

      // Lifesteal / Counters logic mainly applies to player-vs-player interactions in current spec
      if (isPlayer && sourceId) {
          const attacker = state.players.find(p => p.id === sourceId);
          // ROCKY PASSIVE
          if (attacker && attacker.heroId === 'ROCKY' && attacker.health > 0) {
              let healAmount = finalDamage; 
              if (attacker.poisonedUntil > state.lastFrameTime) {
                  healAmount *= 0.2; 
              }
              attacker.health = Math.min(attacker.maxHealth, attacker.health + healAmount);
          }
      }

      return finalDamage;
  };

  // --- GAME LOOP ---
  const update = (timestamp: number) => {
    const state = gameState.current;
    if (state.gameOver) return;

    // Calculate Delta Time
    const deltaTime = timestamp - (state.lastFrameTime || timestamp);
    state.lastFrameTime = timestamp;

    // Run AI Logic if enabled
    if (state.isVsAi && state.players.length >= 2) {
        updateAI(state.players[1], state.players[0], timestamp);
    }

    // SPIDEY SENSE
    const spidey = state.players.find(p => p.heroId === 'SPIDER_MAN');
    const isSpideySenseActive = spidey && spidey.health < spidey.maxHealth * 0.3 && spidey.health > 0;
    if (isSpideySenseActive) {
        const dilation = deltaTime * 0.5; 
        state.effects.forEach(e => e.startTime += dilation);
    }

    // --- TITAN MECHANIC: MOON THROW ---
    if (state.currentMap === 'TITAN') {
        if (!state.hasLowHpEventStarted) {
            const isLowHp = state.players.some(p => p.health > 0 && p.health < p.maxHealth * 0.3);
            if (isLowHp) {
                state.hasLowHpEventStarted = true;
                state.nextMoonTime = timestamp; 
            }
        }

        if (state.hasLowHpEventStarted && timestamp >= state.nextMoonTime) {
            // Target player with HIGHEST HP
            let target = state.players[0];
            if (state.players[1].health > target.health) target = state.players[1];
            
            if (target && target.health > 0) {
                state.projectiles.push({
                    id: Math.random().toString(),
                    x: target.x + target.width/2 - (MOON_SIZE/2),
                    y: -MOON_SIZE,
                    width: MOON_SIZE,
                    height: MOON_SIZE,
                    direction: 0,
                    type: 'moon',
                    ownerId: -1, 
                    color: '#8c8c8c',
                    active: true,
                    vx: 0,
                    vy: 6,
                    playersHit: []
                });
                state.nextMoonTime = timestamp + MOON_REPEAT_INTERVAL;
            }
        }
    }

    // --- WAKANDA MECHANIC: ALIENS ---
    if (state.currentMap === 'WAKANDA') {
        if (timestamp >= state.nextAlienSpawnTime) {
            // Spawn Left
            state.aliens.push({
                id: Math.random().toString(),
                x: -50, y: GROUND_Y_DEFAULT - 50,
                width: 40, height: 50,
                hp: ALIEN_HP, maxHp: ALIEN_HP, damage: ALIEN_DMG,
                vx: 0, direction: 1, lastAttack: 0,
                groundY: GROUND_Y_DEFAULT - 50,
                poisonedUntil: 0,
                poisonStacks: 0,
                poisonDamageAcc: 0
            });
            // Spawn Right
            state.aliens.push({
                id: Math.random().toString(),
                x: CANVAS_WIDTH + 10, y: GROUND_Y_DEFAULT - 50,
                width: 40, height: 50,
                hp: ALIEN_HP, maxHp: ALIEN_HP, damage: ALIEN_DMG,
                vx: 0, direction: -1, lastAttack: 0,
                groundY: GROUND_Y_DEFAULT - 50,
                poisonedUntil: 0,
                poisonStacks: 0,
                poisonDamageAcc: 0
            });
            state.nextAlienSpawnTime = timestamp + ALIEN_SPAWN_INTERVAL;
        }

        // Update Aliens
        for (let i = state.aliens.length - 1; i >= 0; i--) {
            const alien = state.aliens[i];
            
            if (alien.hp <= 0) {
                state.effects.push({id: Math.random().toString(), x: alien.x, y: alien.y, type: 'boom', startTime: timestamp, duration: 300});
                state.aliens.splice(i, 1);
                continue;
            }

            // Alien Poison Logic
            if (timestamp < alien.poisonedUntil) {
                const stackCount = alien.poisonStacks || 1;
                const damagePerMs = (15 * stackCount) / 1000;
                alien.poisonDamageAcc += damagePerMs * deltaTime;
                if (alien.poisonDamageAcc >= 1) {
                    const dmg = Math.floor(alien.poisonDamageAcc);
                    applyDamage(alien, dmg, null, 'POISON', state);
                    alien.poisonDamageAcc -= dmg;
                    state.effects.push({id: Math.random().toString(), x: alien.x + alien.width/2, y: alien.y, type: 'poison', startTime: timestamp, duration: 200});
                }
            } else {
                alien.poisonStacks = 0;
                alien.poisonDamageAcc = 0;
            }

            // Move towards closest player
            let target = state.players[0];
            const d1 = Math.abs(state.players[0].x - alien.x);
            const d2 = Math.abs(state.players[1].x - alien.x);
            if (d2 < d1 && state.players[1].health > 0) target = state.players[1];
            if (state.players[0].health <= 0 && state.players[1].health > 0) target = state.players[1];
            if (state.players[1].health <= 0) target = state.players[0];

            const dist = target.x - alien.x;
            const range = 40;
            
            // Handle River Physics for Aliens (Simple gravity/floor check)
            const inRiver = alien.x > 350 && alien.x < 650;
            const targetGround = inRiver ? RIVER_Y - alien.height : GROUND_Y_DEFAULT - alien.height;
            
            // Gravity/Floor snapping
            if (alien.y < targetGround) {
                alien.y += 5;
            } else {
                alien.y = targetGround;
            }

            // Movement
            if (Math.abs(dist) > range) {
                const moveSpeed = inRiver ? 1.5 : 2.5;
                alien.vx = Math.sign(dist) * moveSpeed;
                alien.x += alien.vx;
                alien.direction = Math.sign(dist);
            } else {
                // Attack
                if (timestamp - alien.lastAttack > 1000) {
                    applyDamage(target, alien.damage, null, 'ALIEN', state);
                    state.effects.push({id: Math.random().toString(), x: target.x, y: target.y, type: 'hit', startTime: timestamp, duration: 200});
                    alien.lastAttack = timestamp;
                }
            }
        }
    }

    // 1. Update Players
    state.players.forEach(p => {
        const opponent = state.players.find(o => o.id !== p.id)!;
        
        // HULK REGEN
        if (p.heroId === 'HULK' && p.health > 0 && p.health < p.maxHealth) {
            if (timestamp - p.lastRegenTick > 1000) { 
                let regen = 3; // Fixed 3 HP heal every 1 second
                if (p.poisonedUntil > timestamp) regen *= 0.2; 
                p.health = Math.min(p.maxHealth, p.health + regen);
                p.lastRegenTick = timestamp;
            }
        }
        
        const timeScale = (isSpideySenseActive && p.heroId !== 'SPIDER_MAN') ? 0.5 : 1.0;
        
        let activeKeys = keysPressed.current;
        let activeJustPressed = justPressed.current;
        if (state.isVsAi && p.id === 2) {
            activeKeys = aiKeysPressed.current;
            activeJustPressed = aiJustPressed.current;
        }

        updatePlayer(p, opponent, activeKeys, activeJustPressed, timestamp, state, timeScale, deltaTime);
    });

    // 2. Update Projectiles
    updateProjectiles(state, timestamp, isSpideySenseActive);

    // 3. Update Effects
    state.effects = state.effects.filter(e => timestamp < e.startTime + e.duration);

    // 4. Check Win Condition
    if (state.players[0].health <= 0 || state.players[1].health <= 0) {
      state.gameOver = true;
      if (state.players[0].health <= 0 && state.players[1].health <= 0) {
         setWinnerMessage("DRAW!");
      } else if (state.players[1].health <= 0) {
         setWinnerMessage("PLAYER 1 WINS!");
      } else {
         setWinnerMessage("PLAYER 2 WINS!");
      }
      setTimeout(() => setMode('MENU'), 3000);
    }
    
    justPressed.current.clear();
    aiJustPressed.current.clear();
  };

  const getCastDuration = (heroId: string, skillType: 'S1' | 'S2'): number => {
      switch (heroId) {
          case 'IRON_MAN': return skillType === 'S1' ? 600 : 0;
          case 'HULK': return 300; 
          case 'SPIDER_MAN': return 0;
          case 'THOR': return skillType === 'S1' ? 300 : 400;
          case 'ROCKY': return 0;
          default: return 500;
      }
  };

  const updatePlayer = (
      p: PlayerState, 
      opponent: PlayerState, 
      keys: Set<string>, 
      justPressedKeys: Set<string>, 
      time: number, 
      state: GameState,
      timeScale: number,
      deltaTime: number
  ) => {
    const controls = p.id === 1 ? CONTROLS_P1 : CONTROLS_P2;

    // Determine Ground Level
    let groundY = GROUND_Y_DEFAULT;
    let inRiver = false;
    if (state.currentMap === 'WAKANDA') {
        if (p.x > 350 && p.x < 650) {
            groundY = RIVER_Y;
            inRiver = true;
        }
    }

    if (p.heroId === 'IRON_MAN' && time > p.buffEndTime) {
        p.speedMultiplier = 1;
        p.damageMultiplier = 1;
    }

    if (p.castingSkill && (p.grabbedBy !== null || time < p.stunnedUntil)) {
        p.castingSkill = null; 
    }

    if (p.castingSkill) {
        p.vx *= 0.5;
        if (!p.isGrounded && p.heroId !== 'IRON_MAN') {
             p.vy += GRAVITY * timeScale;
        }
        p.y += p.vy;
        if (p.y + p.height >= groundY) {
            p.y = groundY - p.height;
            p.vy = 0;
            p.isGrounded = true;
        }
        if (time >= p.castEndTime) {
             if (p.castingSkill === 'S1') {
                 executeSkill1(p, opponent, time, state, keys);
                 p.lastS1 = time; 
             } else {
                 executeSkill2(p, opponent, time, state, keys);
                 p.lastS2 = time; 
             }
             p.castingSkill = null; 
        }
        return; 
    }

    if (isPressed(justPressedKeys, controls.dodge)) {
        const isSpideyOnCooldown = p.heroId === 'SPIDER_MAN' && (time - p.lastDodgePress < 500);
        if (!isSpideyOnCooldown) {
            p.lastDodgePress = time;
            if (p.heroId === 'SPIDER_MAN') {
                p.grabbedBy = null;
                p.stunnedUntil = 0;
                p.poisonedUntil = 0;
                p.poisonStacks = 0;
                state.effects.push({
                    id: Math.random().toString(),
                    x: p.x, y: p.y - 30,
                    type: 'dodge_text',
                    startTime: time,
                    duration: 500
                });
            }
        }
    }

    if (p.heroId === 'ROCKY' && isPressed(keys, controls.skill2) && time - p.lastS2 > getHeroData(p.heroId).s2_cd) {
        executeSkill2(p, opponent, time, state, keys);
        p.lastS2 = time;
    }

    if (time < p.poisonedUntil) {
        const stackCount = p.poisonStacks || 1;
        const damagePerMs = (15 * stackCount) / 1000; 
        p.poisonDamageAcc += damagePerMs * deltaTime; 
        if (p.poisonDamageAcc >= 1) {
            const dmg = Math.floor(p.poisonDamageAcc);
            applyDamage(p, dmg, null, 'POISON', state);
            p.poisonDamageAcc -= dmg;
            state.effects.push({id: Math.random().toString(), x: p.x + p.width/2, y: p.y, type: 'poison', startTime: time, duration: 200});
        }
    } else {
        p.poisonStacks = 0;
        p.poisonDamageAcc = 0;
    }

    if (p.grabbedBy !== null) {
        if (time > p.grabReleaseTime) {
            p.grabbedBy = null;
            applyDamage(p, 45, state.players.find(x => x.id === p.grabbedBy)?.id || null, 'GRAB', state);
            p.vy = -10 * timeScale; 
            p.vx = (p.x < CANVAS_WIDTH/2 ? 1 : -1) * 10 * timeScale;
            p.stunnedUntil = time + 500;
        } else {
            const grabber = state.players.find(pl => pl.id === p.grabbedBy);
            if (grabber) {
                const handX = grabber.facingLeft ? grabber.x - 20 : grabber.x + grabber.width + 20;
                if (handX <= 0 || handX + p.width >= CANVAS_WIDTH) {
                    if (Math.random() < 0.1) { 
                       state.effects.push({id: Math.random().toString(), x: handX <= 0 ? 0 : CANVAS_WIDTH, y: p.y, type: 'boom', startTime: time, duration: 200});
                    }
                }
                p.x = handX - p.width/2;
                p.y = grabber.y - 40;
                p.vx = 0;
                p.vy = 0;
            }
        }
        return;
    }

    if (time < p.stunnedUntil) {
      // Iron Man Anti-Gravity Stun when hit by Thor's Thunder
      if (p.heroId === 'IRON_MAN' && time < p.flyingUntil) {
         p.vy = 0; 
         p.vx *= 0.8; 
         p.y += p.vy * timeScale;
         p.x += p.vx * timeScale;
      } else {
         p.vy += GRAVITY * timeScale;
         p.y += p.vy * timeScale;
         p.x += p.vx * timeScale;
         if (p.y + p.height >= groundY) {
            p.y = groundY - p.height;
            p.vy = 0;
            p.vx *= 0.8; 
         }
      }
      return;
    }

    // --- MOVEMENT ---
    const isFlying = p.heroId === 'IRON_MAN' && time >= p.stunnedUntil; 
    let cancelledSwing = false;
    if (p.heroId === 'SPIDER_MAN' && p.swingAnchor) {
        if (isPressed(justPressedKeys, controls.skill1)) {
            p.swingAnchor = null;
            cancelledSwing = true;
        }
    }
    const isSwinging = p.swingAnchor !== null;

    // Apply River Slow
    let speedMod = p.speedMultiplier;
    if (inRiver) speedMod *= 0.85;

    const currentSpeed = p.speed * speedMod * timeScale;

    if (!p.isSuperJumping && !isSwinging) { 
        if (isPressed(keys, controls.left)) {
            p.vx = -currentSpeed;
            p.facingLeft = true;
        } else if (isPressed(keys, controls.right)) {
            p.vx = currentSpeed;
            p.facingLeft = false;
        } else {
            p.vx *= Math.pow(FRICTION, timeScale); 
            if (Math.abs(p.vx) < 0.1) p.vx = 0;
        }
    } else if (timeScale !== 1) {
        p.vx *= Math.pow(0.95, timeScale); 
    }

    if (isFlying) {
        p.vy = 0; 
        if (isPressed(keys, controls.up)) p.vy = -currentSpeed;
        if (isPressed(keys, controls.down)) p.vy = currentSpeed;
        p.color = p.damageMultiplier > 1 ? COLORS.YELLOW : p.baseColor;
    } else {
        p.color = p.baseColor;
        p.vy += GRAVITY * timeScale;
        if (isPressed(keys, controls.up) && p.isGrounded && !p.isSuperJumping) {
            p.vy = JUMP_FORCE * timeScale;
            // Jump dampening in water? Maybe not needed for simple logic
            p.isGrounded = false;
        }
    }

    p.x += p.vx; 
    p.y += p.vy;

    if (p.x < 0) { p.x = 0; p.vx = 0; }
    if (p.x + p.width > CANVAS_WIDTH) { p.x = CANVAS_WIDTH - p.width; p.vx = 0; }

    if (isFlying) {
       if (p.y < 0) p.y = 0;
       if (p.y + p.height > groundY) p.y = groundY - p.height;
    } else {
       if (p.y + p.height >= groundY) {
          p.y = groundY - p.height;
          p.vy = 0;
          
          if (p.isSuperJumping) {
             p.isSuperJumping = false;
             if (opponent.grabbedBy === p.id) {
                opponent.grabbedBy = null;
                opponent.y = groundY - opponent.height;
                opponent.x = p.x + (p.facingLeft ? -40 : 40);
             }
             state.effects.push({
                 id: Math.random().toString(),
                 x: p.x + p.width/2,
                 y: p.y + p.height,
                 type: 'boom',
                 startTime: time,
                 duration: 500
             });
             const dist = Math.abs((p.x + p.width/2) - (opponent.x + opponent.width/2));
             if (dist < 150 && Math.abs((p.y + p.height) - (opponent.y + opponent.height)) < 50) {
                 applyDamage(opponent, 50, p.id, 'SLAM', state);
                 opponent.stunnedUntil = time + 2000; 
                 opponent.vy = 20; 
             }
          }
          if (p.swingAnchor) p.swingAnchor = null;
          p.isGrounded = true;
       } else {
          p.isGrounded = false;
       }
    }

    if (!cancelledSwing && isPressed(keys, controls.skill1) && time - p.lastS1 > getHeroData(p.heroId).s1_cd) {
       const castTime = getCastDuration(p.heroId, 'S1');
       if (castTime > 0) {
           p.castingSkill = 'S1';
           p.castEndTime = time + (castTime / timeScale);
       } else {
           executeSkill1(p, opponent, time, state, keys);
           p.lastS1 = time;
       }
    } else if (isPressed(keys, controls.skill2) && time - p.lastS2 > getHeroData(p.heroId).s2_cd) {
       if (p.heroId === 'HULK' && opponent.grabbedBy === p.id) {
            executeSkill2(p, opponent, time, state, keys);
            p.lastS2 = time;
       } else {
           const castTime = getCastDuration(p.heroId, 'S2');
           if (castTime > 0) {
               p.castingSkill = 'S2';
               p.castEndTime = time + (castTime / timeScale);
           } else {
               executeSkill2(p, opponent, time, state, keys);
               p.lastS2 = time;
           }
       }
    }

    const currentAttackDelay = p.heroId === 'ROCKY' ? 500 : BASIC_ATTACK_DELAY;
    if (isPressed(justPressedKeys, controls.basicAttack) && time - p.lastBasicAttack > currentAttackDelay) {
      executeBasicAttack(p, opponent, time, state, keys);
    }
  };

  const getHeroData = (heroId: string) => {
    return HEROES.find(h => h.id === heroId)!;
  };

  const executeBasicAttack = (p: PlayerState, opponent: PlayerState, time: number, state: GameState, keys: Set<string>) => {
      if (time - p.lastBasicAttack > COMBO_TIMEOUT) {
          p.comboCount = 0;
      }
      const controls = p.id === 1 ? CONTROLS_P1 : CONTROLS_P2;
      const direction = p.facingLeft ? -1 : 1;
      const reach = 80;

      // Check for Decoy Hits (Global for all basic attacks)
      for (let i = state.decoys.length - 1; i >= 0; i--) {
          const decoy = state.decoys[i];
          if (decoy.ownerId !== p.id) { // Don't hit own decoys
              // Simple reach check for melee
              const hitbox = { x: p.x + (direction * 40), y: p.y, width: 80, height: 70 };
              if (p.heroId === 'HULK') hitbox.width = 100;
              
              if (checkRectCollision(hitbox, decoy)) {
                   decoy.health -= 1;
                   if (decoy.health <= 0) {
                       state.decoys.splice(i, 1);
                       state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'boom', startTime: time, duration: 200});
                   } else {
                       state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'hit', startTime: time, duration: 200});
                   }
              }
          }
      }

      if (p.heroId === 'IRON_MAN') {
          const isDown = isPressed(keys, controls.down);
          const isForward = (p.facingLeft && isPressed(keys, controls.left)) || (!p.facingLeft && isPressed(keys, controls.right));
          const isDiagonal = isDown && isForward;
          const speed = 20;
          let vx = speed * direction;
          let vy = 0;
          if (isDiagonal) {
             const diagSpeed = Math.sqrt((speed * speed) / 2);
             vx = diagSpeed * direction;
             vy = diagSpeed; 
          }
          state.projectiles.push({
              id: Math.random().toString(),
              x: p.facingLeft ? p.x : p.x + p.width,
              y: p.y + 25,
              width: 15, height: 15,
              direction: direction,
              type: 'energy_ball',
              ownerId: p.id,
              color: COLORS.YELLOW,
              active: true,
              vx, vy
          });
      } else if (p.heroId === 'THOR') {
          const currentCombo = p.comboCount % 2;
          let hit = checkCollision(p, opponent, reach);
          // Check Aliens hit
          state.aliens.forEach(alien => {
             if (checkRectCollision({x: p.x + (direction * 40), y: p.y, width: 40, height: 70}, alien)) {
                 applyDamage(alien, 20, p.id, 'HIT', state);
                 state.effects.push({id: Math.random().toString(), x: alien.x, y: alien.y, type: 'hit', startTime: time, duration: 200});
             }
          });
          if (hit) {
              if (currentCombo === 0) {
                  applyDamage(opponent, 20, p.id, 'HIT', state);
                  opponent.vx = direction * 5;
              } else {
                  applyDamage(opponent, 20, p.id, 'HIT', state);
                  opponent.vy = -15; 
                  opponent.vx = direction * 2;
                  opponent.stunnedUntil = time + 200; 
                  state.effects.push({id: Math.random().toString(), x: opponent.x, y: opponent.y - 100, type: 'lightning', startTime: time, duration: 200});
              }
              state.effects.push({id: Math.random().toString(), x: opponent.x, y: opponent.y, type: 'hit', startTime: time, duration: 200});
          }
      } else if (p.heroId === 'SPIDER_MAN') {
          const currentCombo = p.comboCount % 4;
          let hit = checkCollision(p, opponent, reach);
          state.aliens.forEach(alien => {
             if (checkRectCollision({x: p.x + (direction * 40), y: p.y, width: 40, height: 70}, alien)) {
                 applyDamage(alien, 25, p.id, 'HIT', state);
             }
          });
          if (hit) {
               if (currentCombo === 0 || currentCombo === 1) {
                   applyDamage(opponent, 25, p.id, 'HIT', state);
                   opponent.vx = direction * 2;
               } else if (currentCombo === 2) {
                   applyDamage(opponent, 25, p.id, 'HIT', state);
                   opponent.vy = -10;
                   opponent.stunnedUntil = time + 100; 
               } else if (currentCombo === 3) {
                   applyDamage(opponent, 25, p.id, 'HIT', state);
                   opponent.vx = direction * 15;
                   opponent.stunnedUntil = time + 300;
               }
               state.effects.push({id: Math.random().toString(), x: opponent.x, y: opponent.y, type: 'hit', startTime: time, duration: 200});
          }
      } else if (p.heroId === 'HULK') {
          let hit = checkCollision(p, opponent, reach + 20);
          state.aliens.forEach(alien => {
             if (checkRectCollision({x: p.x + (direction * 40), y: p.y, width: 60, height: 70}, alien)) {
                 applyDamage(alien, 30, p.id, 'HIT', state);
             }
          });
          if (hit) {
              applyDamage(opponent, 30, p.id, 'HIT', state);
              opponent.vx = direction * 10;
              state.effects.push({id: Math.random().toString(), x: p.x + (p.width/2) + (direction * 50), y: p.y + 30, type: 'sonic_boom', startTime: time, duration: 300});
          } else {
              state.effects.push({id: Math.random().toString(), x: p.x + (p.width/2) + (direction * 50), y: p.y + 30, type: 'sonic_boom', startTime: time, duration: 300});
          }
      } else if (p.heroId === 'ROCKY') {
          for(let i=0; i<2; i++) {
             state.projectiles.push({
                id: Math.random().toString(),
                x: p.facingLeft ? p.x : p.x + p.width,
                y: p.y + 25 + (i * 10), 
                width: 12, height: 12,
                direction: direction,
                type: 'toxic_shot',
                ownerId: p.id,
                color: COLORS.TOXIC,
                active: true,
                vx: (direction * 15) - (i * 2), 
                vy: 0
             });
          }
          state.decoys.forEach(decoy => {
              if (decoy.ownerId === p.id) {
                  decoy.lastBasicAttack = time; 
                  const dDir = decoy.facingLeft ? -1 : 1;
                  for(let i=0; i<2; i++) {
                     state.projectiles.push({
                        id: Math.random().toString(),
                        x: decoy.facingLeft ? decoy.x : decoy.x + decoy.width,
                        y: decoy.y + 25 + (i * 10), 
                        width: 12, height: 12,
                        direction: dDir,
                        type: 'toxic_shot',
                        ownerId: p.id, 
                        color: COLORS.TOXIC,
                        active: true,
                        vx: (dDir * 15) - (i * 2), 
                        vy: 0
                     });
                  }
              }
          });
      }

      p.comboCount++;
      p.lastBasicAttack = time;
  }

  const executeSkill1 = (p: PlayerState, opponent: PlayerState, time: number, state: GameState, keys: Set<string>) => {
    const controls = p.id === 1 ? CONTROLS_P1 : CONTROLS_P2;
    const direction = p.facingLeft ? -1 : 1;
    
    if (p.heroId === 'IRON_MAN') {
       p.vx = -direction * 8; 
       const isDown = isPressed(keys, controls.down);
       const isForward = (p.facingLeft && isPressed(keys, controls.left)) || (!p.facingLeft && isPressed(keys, controls.right));
       const isDiagonal = isDown && isForward;
       p.lastAttackIsDiagonal = isDiagonal; 
       
       // Handle hit for opponent
       if (isDiagonal) {
           const opCx = opponent.x + opponent.width/2;
           const opCy = opponent.y + opponent.height/2;
           const pCx = p.x + p.width/2;
           const pCy = p.y + 25;
           const dx = opCx - pCx;
           const dy = opCy - pCy;
           const beamWidth = 120; 
           const distAlongBeam = Math.sqrt(dx*dx + dy*dy);
           const idealY = pCy + Math.abs(dx);
           const hit = (Math.sign(dx) === direction) && (Math.abs(opCy - idealY) < beamWidth) && distAlongBeam < 800;
           if (hit) {
              applyDamage(opponent, 25, p.id, 'LASER', state); 
              opponent.vx = direction * 5; 
              opponent.vy = 5; 
           }
           // Handle Alien Hits
           state.aliens.forEach(alien => {
                const aCx = alien.x + alien.width/2;
                const aCy = alien.y + alien.height/2;
                const adx = aCx - pCx;
                const ady = aCy - pCy;
                const aDist = Math.sqrt(adx*adx + ady*ady);
                const aIdealY = pCy + Math.abs(adx);
                if ((Math.sign(adx) === direction) && (Math.abs(aCy - aIdealY) < beamWidth) && aDist < 800) {
                     applyDamage(alien, 25, p.id, 'LASER', state);
                }
           });
       } else {
           const yDiff = Math.abs((p.y + p.height/2) - (opponent.y + opponent.height/2));
           if (yDiff < 120) { 
             if ((p.facingLeft && opponent.x < p.x) || (!p.facingLeft && opponent.x > p.x)) {
                applyDamage(opponent, 25, p.id, 'LASER', state); 
                opponent.vx = direction * 5; 
             }
           }
           state.aliens.forEach(alien => {
                const ayDiff = Math.abs((p.y + p.height/2) - (alien.y + alien.height/2));
                if (ayDiff < 120) {
                     if ((p.facingLeft && alien.x < p.x) || (!p.facingLeft && alien.x > p.x)) {
                         applyDamage(alien, 25, p.id, 'LASER', state);
                     }
                }
           });
           // Decoy Laser Hit
           for(let i=state.decoys.length-1; i>=0; i--) {
                const decoy = state.decoys[i];
                if(decoy.ownerId !== p.id) {
                     const yDiff = Math.abs((p.y + p.height/2) - (decoy.y + decoy.height/2));
                     if (yDiff < 120) {
                         if ((p.facingLeft && decoy.x < p.x) || (!p.facingLeft && decoy.x > p.x)) {
                             decoy.health -= 1;
                             if (decoy.health <= 0) {
                                 state.decoys.splice(i, 1);
                                 state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'boom', startTime: time, duration: 200});
                             } else {
                                 state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'hit', startTime: time, duration: 200});
                             }
                         }
                     }
                }
           }
       }

    } else if (p.heroId === 'HULK') {
       if (!p.isSuperJumping) p.vx = direction * 15; 
       const grabPadding = p.isSuperJumping ? 100 : 50; 
       if (checkCollision(p, opponent, grabPadding)) {
         opponent.grabbedBy = p.id;
         opponent.grabReleaseTime = time + (p.isSuperJumping ? 3000 : 1000);
       }
    } else if (p.heroId === 'THOR') {
       p.vx = direction * 5; 
       state.projectiles.push({
         id: Math.random().toString(),
         x: p.x + p.width/2,
         y: p.y + p.height/2,
         width: 30, height: 30,
         direction,
         type: 'hammer',
         ownerId: p.id,
         color: COLORS.GRAY,
         active: true,
         returnMode: false,
         distanceTraveled: 0,
         maxDistance: 500,
         rotation: 0
       });
    } else if (p.heroId === 'SPIDER_MAN') {
       p.vx = 20 * direction;
       p.vy = -12;
       p.isGrounded = false;
       const anchorX = p.x + (direction * 250);
       const anchorY = Math.max(0, p.y - 300);
       p.swingAnchor = { x: anchorX, y: anchorY };
    } else if (p.heroId === 'ROCKY') {
        p.invisibleUntil = time + 1000;
        state.decoys = state.decoys.filter(d => d.ownerId !== p.id);
        
        // Only 1 Decoy now
        state.decoys.push({
            id: Math.random().toString(),
            ownerId: p.id,
            x: p.x + (p.facingLeft ? 60 : -60), // Spawn behind
            y: p.y,
            width: p.width,
            height: p.height,
            health: 2, // 2 HP
            maxHealth: 50,
            facingLeft: p.facingLeft,
            createdAt: time,
            lastBasicAttack: 0
        });
    }
  };

  const executeSkill2 = (p: PlayerState, opponent: PlayerState, time: number, state: GameState, keys: Set<string>) => {
    const controls = p.id === 1 ? CONTROLS_P1 : CONTROLS_P2;

    if (p.heroId === 'IRON_MAN') {
       p.buffEndTime = time + 5000;
       p.speedMultiplier = 2.0; 
       p.damageMultiplier = 1.7; 
    } else if (p.heroId === 'HULK') {
       const direction = p.facingLeft ? -1 : 1;
       p.isSuperJumping = true;
       p.isGrounded = false;
       const upPressed = isPressed(keys, controls.up);
       const leftPressed = isPressed(keys, controls.left);
       const rightPressed = isPressed(keys, controls.right);
       const forwardPressed = (direction === -1 && leftPressed) || (direction === 1 && rightPressed);

       if (upPressed) {
           p.vy = -28;
           p.vx = direction * 5; 
       } else if (forwardPressed || leftPressed || rightPressed) {
           const dashDir = leftPressed ? -1 : 1;
           p.vy = -15; 
           p.vx = dashDir * 25; 
           p.facingLeft = dashDir === -1;
       } else {
           p.vy = -22;
           p.vx = direction * 12;
       }

    } else if (p.heroId === 'THOR') {
       p.vy = -10; 
       applyDamage(opponent, 15, p.id, 'THUNDER', state); 
       
       if (opponent.heroId === 'IRON_MAN') {
           // Iron Man Counter-Logic
           opponent.stunnedUntil = time + 2000;
           // Remove anti-gravity (flyingUntil) and force him down
           opponent.vy = 30; 
           opponent.vx = 0;
           
           // Fire 5 Lasers back at Thor
           for(let i=0; i<5; i++) {
               const spreadY = (Math.random() - 0.5) * 40;
               state.projectiles.push({
                   id: Math.random().toString(),
                   x: opponent.x + opponent.width/2,
                   y: opponent.y + 25 + spreadY,
                   width: 15, height: 15,
                   direction: opponent.facingLeft ? -1 : 1,
                   type: 'energy_ball',
                   ownerId: opponent.id,
                   color: COLORS.RED,
                   active: true,
                   vx: (opponent.facingLeft ? -1 : 1) * 25, 
                   vy: (Math.random() - 0.5) * 5 
               });
           }
       } else {
           opponent.vy = 20; 
           opponent.stunnedUntil = time + 2000; 
       }
       
       state.effects.push({id: Math.random().toString(), x: opponent.x + opponent.width/2, y: opponent.y - 100, type: 'lightning', startTime: time, duration: 400});
       // Damage Aliens
       state.aliens.forEach(alien => {
           applyDamage(alien, 15, p.id, 'THUNDER', state);
           state.effects.push({id: Math.random().toString(), x: alien.x + alien.width/2, y: alien.y - 100, type: 'lightning', startTime: time, duration: 400});
       });
       // Damage Decoys
       for(let i=state.decoys.length-1; i>=0; i--) {
          const decoy = state.decoys[i];
          if (decoy.ownerId !== p.id) {
               decoy.health -= 1;
               if (decoy.health <= 0) {
                   state.decoys.splice(i, 1);
                   state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'boom', startTime: time, duration: 200});
               } else {
                   state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'hit', startTime: time, duration: 200});
               }
          }
       }

    } else if (p.heroId === 'SPIDER_MAN') {
       const direction = p.facingLeft ? -1 : 1;
       p.vx = -direction * 8; 
       state.projectiles.push({
         id: Math.random().toString(),
         x: p.x + p.width/2,
         y: p.y + p.height/2,
         width: 20, height: 20,
         direction,
         type: 'web',
         ownerId: p.id,
         color: COLORS.WHITE,
         active: true
       });
    } else if (p.heroId === 'ROCKY') {
        let farthestDist = -1;
        let farthestIndex = -1;
        state.decoys.forEach((d, idx) => {
            if (d.ownerId === p.id) {
                const dist = Math.sqrt(Math.pow(p.x - d.x, 2) + Math.pow(p.y - d.y, 2));
                if (dist > farthestDist) {
                    farthestDist = dist;
                    farthestIndex = idx;
                }
            }
        });
        if (farthestIndex !== -1) {
            const decoy = state.decoys[farthestIndex];
            const tempX = p.x;
            const tempY = p.y;
            p.x = decoy.x;
            p.y = decoy.y;
            decoy.x = tempX;
            decoy.y = tempY;
            state.effects.push({id: Math.random().toString(), x: p.x, y: p.y, type: 'boom', startTime: time, duration: 200});
            p.grabbedBy = null;
            p.stunnedUntil = 0;
            p.flyingUntil = 0;
        }
    }
  };

  const updateProjectiles = (state: GameState, time: number, isSpideySenseActive: boolean) => {
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
       const proj = state.projectiles[i];
       
       if (proj.type === 'moon') {
           const speed = (proj.vy || 0) * (isSpideySenseActive ? 0.5 : 1.0);
           proj.y += speed;
           state.players.forEach(p => {
               if (proj.playersHit && !proj.playersHit.includes(p.id)) {
                    if (checkRectCollision(proj, p)) {
                        applyDamage(p, MOON_DAMAGE, null, 'MOON', state);
                        p.stunnedUntil = time + 1000; 
                        p.vy = 10; 
                        if (!proj.playersHit) proj.playersHit = [];
                        proj.playersHit.push(p.id);
                        state.effects.push({id: Math.random().toString(), x: p.x, y: p.y, type: 'boom', startTime: time, duration: 500});
                    }
               }
           });
           if (proj.y + proj.height >= GROUND_Y_DEFAULT) {
               state.effects.push({id: Math.random().toString(), x: proj.x + proj.width/2, y: GROUND_Y_DEFAULT, type: 'boom', startTime: time, duration: 800});
               state.projectiles.splice(i, 1);
           }
           continue;
       }

       const opponent = state.players.find(p => p.id !== proj.ownerId)!;
       const owner = state.players.find(p => p.id === proj.ownerId);
       const speedScale = (isSpideySenseActive && owner?.heroId !== 'SPIDER_MAN') ? 0.5 : 1.0;

       let baseSpeed = 15;
       if (owner?.heroId === 'IRON_MAN' && proj.type === 'energy_ball') baseSpeed = 30;

       const speed = baseSpeed * speedScale;

       if (proj.type === 'web') {
          proj.x += speed * proj.direction;
          if (proj.x < 0 || proj.x > CANVAS_WIDTH) {
             state.projectiles.splice(i, 1);
             continue;
          }
          if (checkRectCollision(proj, opponent)) {
             opponent.stunnedUntil = time + 1500; 
             opponent.vy = 20; 
             state.projectiles.splice(i, 1);
             continue;
          }
          // Hit Decoy
          for(let j=state.decoys.length-1; j>=0; j--) {
               const decoy = state.decoys[j];
               if(decoy.ownerId !== proj.ownerId && checkRectCollision(proj, decoy)) {
                   decoy.health -= 1;
                   state.projectiles.splice(i, 1); // Projectile destroyed
                   if (decoy.health <= 0) {
                       state.decoys.splice(j, 1);
                       state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'boom', startTime: time, duration: 200});
                   } else {
                       state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'hit', startTime: time, duration: 200});
                   }
                   break;
               }
          }

       } else if (proj.type === 'hammer') {
          proj.rotation = (proj.rotation || 0) + (0.5 * speedScale);
          if (!proj.returnMode) {
             proj.x += speed * proj.direction;
             proj.distanceTraveled = (proj.distanceTraveled || 0) + speed;
             if (checkRectCollision(proj, opponent)) {
                applyDamage(opponent, 70, proj.ownerId, 'HAMMER', state);
                proj.returnMode = true;
             }
             // Hit Aliens
             state.aliens.forEach(alien => {
                 if (checkRectCollision(proj, alien)) applyDamage(alien, 70, proj.ownerId, 'HAMMER', state);
             });
             // Hit Decoys
             for(let j=state.decoys.length-1; j>=0; j--) {
                  const decoy = state.decoys[j];
                  if(decoy.ownerId !== proj.ownerId && checkRectCollision(proj, decoy)) {
                       decoy.health -= 1;
                       if (decoy.health <= 0) {
                           state.decoys.splice(j, 1);
                           state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'boom', startTime: time, duration: 200});
                       } else {
                           state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'hit', startTime: time, duration: 200});
                       }
                       // Hammer logic: usually returns on hit, but piercing logic might apply? Let's assume it hits and returns or keeps going? 
                       // Previous logic didn't return or destroy. Let's keep it piercing but dealing damage.
                  }
             }

             if (proj.distanceTraveled >= (proj.maxDistance || 500)) {
                proj.returnMode = true;
             }
          } else {
             const owner = state.players.find(p => p.id === proj.ownerId)!;
             const dx = (owner.x + owner.width/2) - proj.x;
             const dy = (owner.y + owner.height/2) - proj.y;
             const dist = Math.sqrt(dx*dx + dy*dy);
             
             if (dist < 40) {
                state.projectiles.splice(i, 1);
                continue;
             }
             const moveSpeed = 25 * speedScale;
             proj.x += (dx / dist) * moveSpeed;
             proj.y += (dy / dist) * moveSpeed;
          }
       } else if (proj.type === 'energy_ball' || proj.type === 'toxic_shot') {
           const vx = (proj.vx !== undefined ? proj.vx : 20 * proj.direction) * speedScale;
           const vy = (proj.vy !== undefined ? proj.vy : 0) * speedScale;
           
           proj.x += vx;
           proj.y += vy;

           if (proj.x < 0 || proj.x > CANVAS_WIDTH || proj.y > GROUND_Y_DEFAULT + 50) {
              state.projectiles.splice(i, 1);
              continue;
           }
           if (checkRectCollision(proj, opponent)) {
               if (proj.type === 'toxic_shot') {
                   const currentStacks = opponent.poisonStacks || 0;
                   opponent.poisonStacks = Math.min(currentStacks + 1, 4);
                   opponent.poisonedUntil = time + 2000; 
                   applyDamage(opponent, 1, proj.ownerId, 'TOXIC_HIT', state); 
               } else {
                   applyDamage(opponent, 20, proj.ownerId, 'ENERGY_BALL', state);
                   opponent.vx = Math.sign(vx) * 2;
               }
               state.effects.push({id: Math.random().toString(), x: opponent.x, y: opponent.y, type: 'hit', startTime: time, duration: 150});
               state.projectiles.splice(i, 1);
               continue;
           }
           // Hit Aliens
           let hitAlien = false;
           state.aliens.forEach(alien => {
               if (checkRectCollision(proj, alien)) {
                   if (proj.type === 'toxic_shot') {
                        // Apply stacking to Aliens
                        const currentStacks = alien.poisonStacks || 0;
                        alien.poisonStacks = Math.min(currentStacks + 1, 4);
                        alien.poisonedUntil = time + 2000;
                        applyDamage(alien, 1, proj.ownerId, 'TOXIC_HIT', state);
                   } else {
                        applyDamage(alien, 20, proj.ownerId, 'ENERGY_BALL', state);
                   }
                   hitAlien = true;
               }
           });
           if (hitAlien) {
                state.projectiles.splice(i, 1);
                continue;
           }
           // Hit Decoys
           let hitDecoy = false;
           for(let j=state.decoys.length-1; j>=0; j--) {
                const decoy = state.decoys[j];
                if(decoy.ownerId !== proj.ownerId && checkRectCollision(proj, decoy)) {
                     decoy.health -= 1;
                     if (decoy.health <= 0) {
                         state.decoys.splice(j, 1);
                         state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'boom', startTime: time, duration: 200});
                     } else {
                         state.effects.push({id: Math.random().toString(), x: decoy.x, y: decoy.y, type: 'hit', startTime: time, duration: 200});
                     }
                     hitDecoy = true;
                }
           }
           if (hitDecoy) {
               state.projectiles.splice(i, 1);
               continue;
           }
       }
    }
  };

  // --- RENDERING ---
  const draw = (ctx: CanvasRenderingContext2D, time: number) => {
    const state = gameState.current;

    // BACKGROUND
    if (state.currentMap === 'TITAN') {
        const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
        gradient.addColorStop(0, '#4a1c1c'); 
        gradient.addColorStop(0.5, '#5e2a2a'); 
        gradient.addColorStop(1, '#1a0f0f'); 
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.fillStyle = '#8c4b4b';
        ctx.beginPath();
        ctx.arc(200, 150, 40, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3d2626';
        ctx.fillRect(0, GROUND_Y_DEFAULT, CANVAS_WIDTH, CANVAS_HEIGHT - GROUND_Y_DEFAULT);
    } else {
        // WAKANDA
        // Sky
        const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
        gradient.addColorStop(0, '#fd5e53'); // Sunset Orange
        gradient.addColorStop(0.4, '#214e6b'); // Blueish
        gradient.addColorStop(1, '#1a2f1c'); // Dark Green
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        
        // Ground (Grass)
        ctx.fillStyle = '#2d5a27'; // Dark green
        ctx.fillRect(0, GROUND_Y_DEFAULT, 350, CANVAS_HEIGHT - GROUND_Y_DEFAULT);
        ctx.fillRect(650, GROUND_Y_DEFAULT, 350, CANVAS_HEIGHT - GROUND_Y_DEFAULT);
        
        // River
        ctx.fillStyle = '#4a90e2';
        ctx.fillRect(350, RIVER_Y, 300, CANVAS_HEIGHT - RIVER_Y);
        // River Walls
        ctx.fillStyle = '#1e3c1a';
        ctx.fillRect(350, GROUND_Y_DEFAULT, 10, CANVAS_HEIGHT - GROUND_Y_DEFAULT);
        ctx.fillRect(640, GROUND_Y_DEFAULT, 10, CANVAS_HEIGHT - GROUND_Y_DEFAULT);
    }

    const spidey = state.players.find(p => p.heroId === 'SPIDER_MAN');
    const isSpideySenseActive = spidey && spidey.health < spidey.maxHealth * 0.3 && spidey.health > 0;

    // --- HUD ---
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 0, CANVAS_WIDTH, 100);
    
    state.players.forEach((p) => {
        const isP1 = p.id === 1;
        const heroInfo = getHeroData(p.heroId);
        const hpPercent = Math.max(0, p.health / p.maxHealth);
        
        ctx.fillStyle = COLORS.WHITE;
        ctx.font = 'bold 24px Bangers';
        ctx.textAlign = isP1 ? 'left' : 'right';
        ctx.fillText(heroInfo.name, isP1 ? 20 : CANVAS_WIDTH - 20, 30);

        ctx.fillStyle = '#444';
        const barWidth = 400;
        const barX = isP1 ? 20 : CANVAS_WIDTH - 20 - barWidth;
        ctx.fillRect(barX, 40, barWidth, 25);

        ctx.fillStyle = hpPercent > 0.5 ? COLORS.GREEN : (hpPercent > 0.2 ? COLORS.YELLOW : COLORS.RED);
        if (isP1) {
            ctx.fillRect(barX, 40, barWidth * hpPercent, 25);
        } else {
            ctx.fillRect(barX + barWidth * (1 - hpPercent), 40, barWidth * hpPercent, 25);
        }
        
        let statusText = "";
        if (state.currentMap === 'WAKANDA') statusText += "DEF +20% ";
        if (p.heroId === 'THOR' && p.health > p.maxHealth/2) statusText += "SHIELD ";
        if (p.heroId === 'SPIDER_MAN' && p.health < p.maxHealth*0.3) statusText += "SENSE ";
        if (p.heroId === 'IRON_MAN' && p.damageMultiplier > 1) statusText += "TURBO ";
        if (p.poisonedUntil > time) statusText += `POISON (${p.poisonStacks}) `;
        if (p.stunnedUntil > time) statusText += "STUN ";
        
        if (statusText) {
            ctx.font = '12px sans-serif';
            ctx.fillStyle = COLORS.CYAN;
            ctx.textAlign = isP1 ? 'left' : 'right';
            ctx.fillText(statusText, isP1 ? barX : barX + barWidth, 75);
        }

        // COOLDOWNS
        const s1Rem = Math.max(0, (p.lastS1 + heroInfo.s1_cd) - time);
        const s2Rem = Math.max(0, (p.lastS2 + heroInfo.s2_cd) - time);

        ctx.font = 'bold 15px monospace';
        if (isP1) {
             ctx.textAlign = 'left';
             
             ctx.fillStyle = s1Rem > 0 ? '#777' : COLORS.GREEN;
             const t1 = s1Rem > 0 ? (s1Rem/1000).toFixed(1) : "READY";
             ctx.fillText(`S1: ${t1}`, barX, 92);

             ctx.fillStyle = s2Rem > 0 ? '#777' : COLORS.GREEN;
             const t2 = s2Rem > 0 ? (s2Rem/1000).toFixed(1) : "READY";
             ctx.fillText(`S2: ${t2}`, barX + 110, 92);
        } else {
             ctx.textAlign = 'right';

             ctx.fillStyle = s1Rem > 0 ? '#777' : COLORS.GREEN;
             const t1 = s1Rem > 0 ? (s1Rem/1000).toFixed(1) : "READY";
             ctx.fillText(`S1: ${t1}`, barX + barWidth - 110, 92);

             ctx.fillStyle = s2Rem > 0 ? '#777' : COLORS.GREEN;
             const t2 = s2Rem > 0 ? (s2Rem/1000).toFixed(1) : "READY";
             ctx.fillText(`S2: ${t2}`, barX + barWidth, 92);
        }
    });

    // --- ALIENS ---
    state.aliens.forEach(alien => {
        ctx.save();
        ctx.translate(alien.x + alien.width/2, alien.y + alien.height/2);
        if (alien.direction === -1) ctx.scale(-1, 1);
        
        if (alien.poisonedUntil > time) {
            ctx.fillStyle = COLORS.TOXIC;
            ctx.beginPath();
            ctx.arc(0, -30, 5, 0, Math.PI*2);
            ctx.fill();
        }

        // Simple Monster Shape
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.moveTo(-15, -20);
        ctx.lineTo(15, -20);
        ctx.lineTo(20, 20);
        ctx.lineTo(-20, 20);
        ctx.fill();
        
        // Eyes
        ctx.fillStyle = '#ff0000';
        ctx.beginPath();
        ctx.arc(5, -10, 3, 0, Math.PI * 2);
        ctx.arc(12, -8, 2, 0, Math.PI * 2);
        ctx.fill();
        
        // Teeth
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(-10, 10);
        ctx.lineTo(-5, 20);
        ctx.lineTo(0, 10);
        ctx.fill();

        // HP Bar
        ctx.fillStyle = 'red';
        ctx.fillRect(-20, -35, 40, 5);
        ctx.fillStyle = 'green';
        ctx.fillRect(-20, -35, 40 * (alien.hp/alien.maxHp), 5);

        ctx.restore();
    });

    // --- EFFECTS ---
    state.effects.forEach(e => {
        const age = time - e.startTime;
        const progress = Math.max(0, Math.min(1, age / e.duration));
        
        if (e.type === 'boom') {
            ctx.save();
            ctx.translate(e.x, e.y);
            ctx.globalAlpha = 1 - progress;
            ctx.beginPath();
            ctx.arc(0, 0, 20 + progress * 100, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.ORANGE;
            ctx.fill();
            ctx.restore();
        } else if (e.type === 'hit') {
             ctx.save();
             ctx.translate(e.x + 25, e.y + 35);
             ctx.fillStyle = COLORS.YELLOW;
             ctx.globalAlpha = 1 - progress;
             ctx.beginPath();
             ctx.arc(0, 0, 20 + progress * 20, 0, Math.PI*2);
             ctx.fill();
             ctx.restore();
        } else if (e.type === 'lightning') {
             ctx.save();
             ctx.strokeStyle = COLORS.CYAN;
             ctx.shadowColor = COLORS.BLUE;
             ctx.shadowBlur = 10;
             ctx.lineWidth = 8;
             ctx.beginPath();
             ctx.moveTo(e.x, 0);
             let ly = 0;
             let lx = e.x;
             while(ly < e.y + 100) {
                 ly += 30;
                 lx += (Math.random() - 0.5) * 40;
                 ctx.lineTo(lx, ly);
             }
             ctx.stroke();
             ctx.restore();
        } else if (e.type === 'dodge_text') {
             ctx.save();
             ctx.fillStyle = COLORS.PURPLE;
             ctx.font = 'bold 20px sans-serif';
             ctx.fillText("DODGE!", e.x, e.y - (progress * 50));
             ctx.restore();
        } else if (e.type === 'poison') {
             ctx.save();
             ctx.fillStyle = COLORS.TOXIC;
             ctx.globalAlpha = 0.5;
             ctx.beginPath();
             ctx.arc(e.x, e.y - (progress * 20), 5, 0, Math.PI*2);
             ctx.fill();
             ctx.restore();
        } else if (e.type === 'laser_beam' && e.ex !== undefined && e.ey !== undefined) {
             const owner = state.players.find(pl => pl.id === e.ownerId);
             const isBuffed = owner ? owner.damageMultiplier > 1 : false;

             ctx.save();
             ctx.globalAlpha = 1 - progress;
             
             ctx.shadowBlur = 10;
             ctx.shadowColor = COLORS.RED;
             ctx.strokeStyle = COLORS.RED;
             ctx.lineWidth = isBuffed ? 50 * (1 - progress) : 20 * (1 - progress); 
             ctx.beginPath();
             ctx.moveTo(e.x, e.y);
             ctx.lineTo(e.ex, e.ey);
             ctx.stroke();

             ctx.strokeStyle = '#FFF';
             ctx.lineWidth = 5 * (1 - progress);
             ctx.beginPath();
             ctx.moveTo(e.x, e.y);
             ctx.lineTo(e.ex, e.ey);
             ctx.stroke();
             ctx.restore();
        }
    });

    state.decoys.forEach(d => {
        drawCharacter(ctx, {
            ...d, 
            heroId: 'ROCKY', 
            vx: 0, vy: 0, 
            isGrounded: true, 
            color: COLORS.PURPLE, 
            baseColor: COLORS.PURPLE,
            isSuperJumping: false,
            swingAnchor: null,
            lastS1: 0, lastS2: 0, lastBasicAttack: d.lastBasicAttack, comboCount: 0
        } as any, time, state, true, 1);
    });

    state.players.forEach(p => {
       const animScale = (isSpideySenseActive && p.heroId !== 'SPIDER_MAN') ? 2 : 1;
       drawCharacter(ctx, p, time, state, false, animScale);
    });

    state.projectiles.forEach(proj => {
       ctx.save();
       ctx.translate(proj.x + proj.width/2, proj.y + proj.height/2);
       if (proj.type === 'hammer') {
           ctx.rotate(proj.rotation || 0);
           ctx.fillStyle = '#8B4513';
           ctx.fillRect(-5, -15, 10, 30);
           ctx.fillStyle = '#AAA';
           ctx.fillRect(-15, -15, 30, 20);
       } else if (proj.type === 'web') {
           ctx.strokeStyle = '#DDD';
           ctx.lineWidth = 2;
           ctx.beginPath();
           for(let i=0; i<4; i++) {
               ctx.rotate(Math.PI/4);
               ctx.moveTo(-10, 0);
               ctx.lineTo(10, 0);
           }
           ctx.stroke();
       } else if (proj.type === 'energy_ball') {
           ctx.fillStyle = COLORS.YELLOW;
           ctx.shadowBlur = 5;
           ctx.shadowColor = COLORS.ORANGE;
           ctx.beginPath();
           ctx.arc(0, 0, 8, 0, Math.PI * 2);
           ctx.fill();
           ctx.shadowBlur = 0;
       } else if (proj.type === 'toxic_shot') {
           ctx.fillStyle = COLORS.TOXIC;
           ctx.beginPath();
           ctx.arc(0, 0, 8, 0, Math.PI * 2);
           ctx.fill();
       } else if (proj.type === 'moon') {
           ctx.fillStyle = '#8c8c8c';
           ctx.shadowBlur = 20;
           ctx.shadowColor = '#000';
           ctx.beginPath();
           ctx.arc(0, 0, proj.width/2, 0, Math.PI * 2);
           ctx.fill();
           ctx.fillStyle = '#5c5c5c';
           ctx.beginPath();
           ctx.arc(-40, -40, 30, 0, Math.PI * 2);
           ctx.fill();
           ctx.beginPath();
           ctx.arc(50, 20, 40, 0, Math.PI * 2);
           ctx.fill();
           ctx.beginPath();
           ctx.arc(-20, 60, 20, 0, Math.PI * 2);
           ctx.fill();
           ctx.shadowBlur = 0;
       }
       ctx.restore();
    });
  };

  const drawCharacter = (ctx: CanvasRenderingContext2D, p: PlayerState, time: number, state: GameState, isDecoy: boolean, animScale: number) => {
       if (p.invisibleUntil > time && !isDecoy) {
           ctx.globalAlpha = 0.2; 
       } else {
           ctx.globalAlpha = 1.0;
       }

       if (isDecoy) ctx.globalAlpha = 0.7; 

       const cx = p.x + p.width/2;
       const cy = p.y + p.height/2;

       if (p.poisonedUntil > time) {
           ctx.fillStyle = COLORS.TOXIC;
           ctx.beginPath();
           ctx.arc(cx, p.y - 10, 5, 0, Math.PI*2);
           ctx.fill();
       }

       ctx.strokeStyle = p.color;
       ctx.lineWidth = 5;
       ctx.lineCap = "round";
       const headR = 15;

       const isFlying = p.heroId === 'IRON_MAN' && time >= p.stunnedUntil;
       
       if (isFlying) {
           ctx.save();
           ctx.translate(cx, p.y + p.height);
           ctx.fillStyle = COLORS.ORANGE;
           ctx.beginPath();
           ctx.moveTo(-10, 0);
           ctx.lineTo(0, 25 + Math.random() * 10);
           ctx.lineTo(10, 0);
           ctx.fill();
           ctx.restore();
       }
       
       ctx.beginPath();
       ctx.arc(cx, p.y + headR, headR, 0, Math.PI*2);
       ctx.stroke();

       ctx.beginPath();
       ctx.moveTo(cx, p.y + headR*2);
       ctx.lineTo(cx, p.y + 50);
       ctx.stroke();

       const isAttackingS1 = !isDecoy && ((time - p.lastS1 < 300 * animScale) || p.castingSkill === 'S1');
       const isAttackingS2 = !isDecoy && ((time - p.lastS2 < 300 * animScale) || p.castingSkill === 'S2');
       const isBasicAttacking = (time - p.lastBasicAttack < 200 * animScale);

       ctx.beginPath();
       ctx.moveTo(cx, p.y + 30);
       
       const isGrabbing = p.heroId === 'HULK' && p.id === state.players.find(v => v.grabbedBy === p.id)?.grabbedBy;
       
       if (isGrabbing) {
           const victim = state.players.find(v => v.grabbedBy === p.id);
           if (victim) ctx.lineTo(victim.x + victim.width/2, victim.y + 30);
       } else if (p.swingAnchor) {
            ctx.lineTo(p.swingAnchor.x > cx ? cx + 15 : cx - 15, p.y - 10);
            ctx.moveTo(cx, p.y + 30);
            ctx.lineTo(cx + (p.facingLeft ? 20 : -20), p.y + 40);
       } else if (p.heroId === 'THOR' && isAttackingS2) {
            ctx.lineTo(cx - 20, p.y - 20);
            ctx.moveTo(cx, p.y + 30);
            ctx.lineTo(cx + 20, p.y - 20);
       } else if (p.heroId === 'HULK' && p.isSuperJumping) {
             ctx.lineTo(cx + (p.facingLeft ? -10 : 10), p.y - 25);
       } else if (p.heroId === 'SPIDER_MAN' && isAttackingS2) {
            const armEnd = p.facingLeft ? cx - 40 : cx + 40;
            ctx.lineTo(armEnd, p.y + 30);
            ctx.moveTo(cx, p.y + 30);
            ctx.lineTo(p.facingLeft ? cx + 20 : cx - 20, p.y + 20); 
            ctx.lineTo(p.facingLeft ? cx + 10 : cx - 10, p.y + 10);
       } else if (
           (p.heroId === 'IRON_MAN' && isAttackingS1) || 
           (p.heroId === 'THOR' && isAttackingS1)
       ) {
            let armEndX = p.facingLeft ? cx - 40 : cx + 40;
            let armEndY = p.y + 30;
            if (p.heroId === 'IRON_MAN' && p.lastAttackIsDiagonal) {
                 armEndX = p.facingLeft ? cx - 30 : cx + 30;
                 armEndY = p.y + 60; 
            }
            ctx.lineTo(armEndX, armEndY);
            ctx.moveTo(cx, p.y + 30);
            ctx.lineTo(p.facingLeft ? cx + 10 : cx - 10, p.y + 40);
       } else if (p.heroId === 'HULK' && isAttackingS1) {
            const armEnd = p.facingLeft ? cx - 35 : cx + 35;
            ctx.lineTo(armEnd, p.y + 25); 
            ctx.moveTo(cx, p.y + 30);
            ctx.lineTo(armEnd, p.y + 35); 
       } else if (isBasicAttacking) {
            let armEnd = p.facingLeft ? cx - 40 : cx + 40;
            let armY = p.y + 30;
            if (p.heroId === 'SPIDER_MAN') {
                if (p.comboCount % 4 === 3) {
                   ctx.lineTo(armEnd, p.y - 10);
                } else {
                   ctx.lineTo(armEnd, p.y + 30);
                }
            } else if (p.heroId === 'THOR') {
                if (p.comboCount % 2 === 0) {
                   ctx.lineTo(armEnd, p.y + 40);
                } else {
                   ctx.lineTo(armEnd, p.y - 10);
                }
            } else {
                ctx.lineTo(armEnd, armY);
            }
            ctx.moveTo(cx, p.y + 30);
            ctx.lineTo(p.facingLeft ? cx + 15 : cx - 15, p.y + 25);
       } else {
           if (p.facingLeft) {
             ctx.lineTo(cx - 20, p.y + 20); 
             ctx.moveTo(cx, p.y + 30);
             ctx.lineTo(cx + 15, p.y + 40); 
           } else {
             ctx.lineTo(cx + 20, p.y + 20); 
             ctx.moveTo(cx, p.y + 30);
             ctx.lineTo(cx - 15, p.y + 40); 
           }
       }
       ctx.stroke();

       ctx.beginPath();
       ctx.moveTo(cx, p.y + 50);
       
       if (p.heroId === 'HULK' && p.isSuperJumping) {
           ctx.lineTo(cx - 15, p.y + 40); 
           ctx.moveTo(cx, p.y + 50);
           ctx.lineTo(cx + 15, p.y + 40);
       } else if (p.heroId === 'SPIDER_MAN' && p.swingAnchor) {
           const trail = p.vx > 0 ? -1 : 1;
           ctx.lineTo(cx + (trail * 15), p.y + p.height - 15);
           ctx.moveTo(cx, p.y + 50);
           ctx.lineTo(cx + (trail * 30), p.y + p.height - 10);
       } else if (!p.isGrounded && p.heroId !== 'IRON_MAN' && !isDecoy) {
           ctx.lineTo(cx - 20, p.y + p.height - 10);
           ctx.moveTo(cx, p.y + 50);
           ctx.lineTo(cx + 20, p.y + p.height - 10);
       } else if (isFlying) {
           ctx.lineTo(cx - 5, p.y + p.height + 5);
           ctx.moveTo(cx, p.y + 50);
           ctx.lineTo(cx + 5, p.y + p.height + 5);
       } else {
           ctx.lineTo(cx - 15, p.y + p.height);
           ctx.moveTo(cx, p.y + 50);
           ctx.lineTo(cx + 15, p.y + p.height);
       }
       ctx.stroke();
       ctx.globalAlpha = 1.0;

       if (!isDecoy && p.heroId === 'IRON_MAN' && time - p.lastS1 < 100 * animScale) {
          const y = p.y + 25;
          let startX = p.facingLeft ? p.x : p.x + p.width;
          let endX = p.facingLeft ? 0 : CANVAS_WIDTH;
          let endY = y;

          if (p.lastAttackIsDiagonal) {
              const diagDist = 1000;
              endX = p.facingLeft ? startX - diagDist : startX + diagDist;
              endY = y + diagDist;
          }
          
          ctx.shadowBlur = 20;
          ctx.shadowColor = COLORS.RED;
          ctx.strokeStyle = COLORS.RED;
          ctx.lineWidth = p.damageMultiplier > 1 ? 60 : 40; 
          ctx.beginPath();
          ctx.moveTo(startX, y);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          ctx.shadowBlur = 10;
          ctx.shadowColor = COLORS.WHITE;
          ctx.strokeStyle = '#FFF';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(startX, y);
          ctx.lineTo(endX, endY);
          ctx.stroke();
          ctx.shadowBlur = 0;
       }
  }

  const loop = (time: number) => {
    if (mode === 'GAME') {
      update(time);
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) draw(ctx, time);
      }
    }
    requestRef.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(requestRef.current!);
  }, [mode]);

  const isPressed = (pressedSet: Set<string>, keyCodes: string[]) => {
    return keyCodes.some(k => pressedSet.has(k));
  };

  const checkCollision = (p1: PlayerState, p2: PlayerState, padding: number) => {
    return (
       p1.x < p2.x + p2.width + padding &&
       p1.x + p1.width + padding > p2.x &&
       p1.y < p2.y + p2.height + padding &&
       p1.y + p1.height + padding > p2.y
    );
  };

  const checkRectCollision = (r1: any, r2: any) => {
     return (
        r1.x < r2.x + r2.width &&
        r1.x + r1.width > r2.x &&
        r1.y < r2.y + r2.height &&
        r1.y + r1.height > r2.y
     );
  };

  const lineLine = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number) => {
      const uA = ((x4-x3)*(y1-y3) - (y4-y3)*(x1-x3)) / ((y4-y3)*(x2-x1) - (x4-x3)*(y2-y1));
      const uB = ((x2-x1)*(y1-y3) - (y2-y1)*(x1-x3)) / ((y4-y3)*(x2-x1) - (x4-x3)*(y2-y1));
      return (uA >= 0 && uA <= 1 && uB >= 0 && uB <= 1);
  };

  const lineRect = (x1: number, y1: number, x2: number, y2: number, rx: number, ry: number, rw: number, rh: number) => {
      const left = lineLine(x1,y1,x2,y2, rx,ry,rx,ry+rh);
      const right = lineLine(x1,y1,x2,y2, rx+rw,ry,rx+rw,ry+rh);
      const top = lineLine(x1,y1,x2,y2, rx,ry,rx+rw,ry);
      const bottom = lineLine(x1,y1,x2,y2, rx,ry+rh,rx+rw,ry+rh);
      const inside = (x1 > rx && x1 < rx+rw && y1 > ry && y1 < ry+rh);
      return left || right || top || bottom || inside;
  };

  return (
    <div className="w-full h-screen bg-neutral-900 flex items-center justify-center font-sans">
      {mode === 'MENU' && (
        <MenuScreen onStart={startGame} />
      )}

      {mode === 'GAME' && (
        <div className="relative shadow-2xl border-8 border-gray-700 rounded-lg overflow-hidden">
           <canvas 
             ref={canvasRef} 
             width={CANVAS_WIDTH} 
             height={CANVAS_HEIGHT}
             className="bg-white block"
           />
           {winnerMessage && (
             <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-50">
               <h1 className="text-6xl font-black text-white drop-shadow-[0_5px_5px_rgba(0,0,0,1)] tracking-widest animate-bounce">
                 {winnerMessage}
               </h1>
             </div>
           )}
        </div>
      )}
    </div>
  );
};

export default App;
