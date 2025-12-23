
import { HeroData, Controls } from './types';

export const CANVAS_WIDTH = 1000;
export const CANVAS_HEIGHT = 600;

export const COLORS = {
  WHITE: '#FFFFFF',
  BLACK: '#000000',
  RED: '#C80000', // (200, 0, 0)
  BLUE: '#0000C8', // (0, 0, 200)
  GREEN: '#00C800', // (0, 200, 0)
  YELLOW: '#FFD700',
  CYAN: '#00FFFF',
  PURPLE: '#800080',
  GRAY: '#323232',
  ORANGE: '#FFA500',
  TOXIC: '#39FF14'
};

export const HEROES: HeroData[] = [
  {
    id: 'IRON_MAN',
    name: "IRON MAN",
    color: COLORS.RED,
    speed: 5, // 50% Nerf from 10
    health: 400,
    s1_name: "Laser Beam",
    s1_cd: 1600, // 20% lower from 2000
    s2_name: "Turbo Charge",
    s2_cd: 8000 // 20% lower from 10000
  },
  {
    id: 'HULK',
    name: "HULK",
    color: COLORS.GREEN,
    speed: 3.5,
    health: 600,
    s1_name: "Grab & Throw",
    s1_cd: 1500,
    s2_name: "Super Jump",
    s2_cd: 3000
  },
  {
    id: 'SPIDER_MAN',
    name: "SPIDER-MAN",
    color: '#C80000', 
    speed: 7,
    health: 350,
    s1_name: "Web Swing",
    s1_cd: 1000,
    s2_name: "Web Trap",
    s2_cd: 4000
  },
  {
    id: 'THOR',
    name: "THOR",
    color: COLORS.GRAY,
    speed: 4,
    health: 500,
    s1_name: "Mjolnir",
    s1_cd: 2000,
    s2_name: "Thunder",
    s2_cd: 6000
  },
  {
    id: 'ROCKY',
    name: "ROCKY",
    color: COLORS.PURPLE,
    speed: 4,
    health: 400,
    s1_name: "Disguise",
    s1_cd: 5000,
    s2_name: "Switch",
    s2_cd: 2000
  }
];

export const CONTROLS_P1: Controls = {
  up: ['KeyW'],
  down: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  skill1: ['Space'],
  skill2: ['ShiftLeft'],
  basicAttack: ['KeyF'],
  dodge: ['KeyG']
};

export const CONTROLS_P2: Controls = {
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  skill1: ['Enter', 'NumpadEnter'],
  skill2: ['Quote'],
  basicAttack: ['Semicolon'],
  dodge: ['Period']
};
