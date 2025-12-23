
export interface HeroData {
  id: string;
  name: string;
  color: string;
  speed: number;
  health: number;
  s1_name: string;
  s1_cd: number; // ms
  s2_name: string;
  s2_cd: number; // ms
}

export interface PlayerState {
  id: number; // 1 or 2
  heroId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  
  // Physics
  vx: number;
  vy: number;
  isGrounded: boolean;
  
  health: number;
  maxHealth: number;
  speed: number;
  baseSpeed: number;
  color: string;
  baseColor: string;
  facingLeft: boolean;
  
  // Cooldown timestamps
  lastS1: number;
  lastS2: number;
  
  // Basic Attack Combo
  lastBasicAttack: number;
  comboCount: number;
  lastAttackIsDiagonal?: boolean; // For Iron Man visuals
  
  // Passives & Buffs
  lastRegenTick: number; // For Hulk & Rocky
  buffEndTime: number; // For Iron Man Turbo
  damageMultiplier: number; 
  speedMultiplier: number;

  // Status Effects
  stunnedUntil: number;
  flyingUntil: number; // Kept for legacy, though Iron Man is always flying now
  invisibleUntil: number; // For Rocky
  poisonedUntil: number; // DoT end time
  poisonStacks: number; // Stacking intensity
  poisonDamageAcc: number; // Accumulator for DoT ticks
  
  // Dodge Logic
  lastDodgePress: number; // Timestamp of last G press
  
  // Hulk Specific
  grabbedBy: number | null; 
  grabReleaseTime: number;
  isSuperJumping: boolean; 

  // Spider-Man Specific
  swingAnchor: { x: number, y: number } | null;

  // Skill Casting Logic
  castingSkill: 'S1' | 'S2' | null;
  castEndTime: number;
}

export interface Decoy {
  id: string;
  ownerId: number;
  x: number;
  y: number;
  width: number;
  height: number;
  health: number;
  maxHealth: number;
  facingLeft: boolean;
  createdAt: number;
  lastBasicAttack: number;
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  direction: number; // 1 or -1
  type: 'hammer' | 'web' | 'energy_ball' | 'toxic_shot' | 'moon';
  ownerId: number;
  color: string;
  active: boolean;
  
  // Movement
  vx?: number;
  vy?: number;
  
  // Hammer specific
  returnMode?: boolean;
  distanceTraveled?: number;
  maxDistance?: number;
  rotation?: number; 
  
  // Special properties
  playersHit?: number[]; // For projectiles that don't destroy on impact (like Moon)
}

export interface VisualEffect {
  id: string;
  x: number;
  y: number;
  ex?: number; // End X
  ey?: number; // End Y
  type: 'boom' | 'hit' | 'sonic_boom' | 'shield_break' | 'lightning' | 'dodge_text' | 'poison' | 'laser_beam';
  startTime: number;
  duration: number;
  ownerId?: number;
}

export interface Alien {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  damage: number;
  vx: number;
  direction: number; // 1 or -1
  lastAttack: number;
  groundY: number; // Their specific ground level
  
  // Status Effects
  poisonedUntil: number;
  poisonStacks: number;
  poisonDamageAcc: number;
}

export interface Controls {
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  skill1: string[];
  skill2: string[];
  basicAttack: string[];
  dodge: string[];
}
