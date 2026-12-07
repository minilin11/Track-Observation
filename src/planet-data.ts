export type PlanetId =
  | "mercury"
  | "venus"
  | "earth"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export interface PlanetRecord {
  id: PlanetId;
  name: string;
  code: string;
  subtitle: string;
  description: string;
  diameter: string;
  year: string;
  day: string;
  moons: string;
  temperature: string;
  distance: number;
  size: number;
  orbitSpeed: number;
  rotationSpeed: number;
  axialTilt: number;
  base: string;
  accent: string;
  texture: "craters" | "clouds" | "earth" | "rust" | "bands" | "ice";
  ring?: { inner: number; outer: number; color: string };
}

export const PLANETS: PlanetRecord[] = [
  {
    id: "mercury",
    name: "水星",
    code: "MER",
    subtitle: "被太阳炙烤的信使",
    description: "布满撞击坑的岩石世界，也是太阳系中公转最快的行星。昼夜温差极端。",
    diameter: "4,879 km",
    year: "88 地球日",
    day: "58.6 地球日",
    moons: "0",
    temperature: "167°C 均温",
    distance: 8,
    size: 0.42,
    orbitSpeed: 0.78,
    rotationSpeed: 0.08,
    axialTilt: 0.03,
    base: "#736d68",
    accent: "#b9a896",
    texture: "craters",
  },
  {
    id: "venus",
    name: "金星",
    code: "VEN",
    subtitle: "硫酸云下的灼热世界",
    description: "厚重的二氧化碳大气制造了失控温室效应。它的自转方向与多数行星相反。",
    diameter: "12,104 km",
    year: "224.7 地球日",
    day: "243 地球日",
    moons: "0",
    temperature: "464°C 均温",
    distance: 11,
    size: 0.72,
    orbitSpeed: 0.61,
    rotationSpeed: -0.035,
    axialTilt: 3.09,
    base: "#9b6e38",
    accent: "#e0bd75",
    texture: "clouds",
  },
  {
    id: "earth",
    name: "地球",
    code: "TER",
    subtitle: "已知唯一的生命港湾",
    description: "液态海洋覆盖大部分表面。活跃的地质循环与磁场共同维持着复杂生命的家园。",
    diameter: "12,742 km",
    year: "365.25 日",
    day: "23时 56分",
    moons: "1",
    temperature: "15°C 均温",
    distance: 14.5,
    size: 0.78,
    orbitSpeed: 0.5,
    rotationSpeed: 0.42,
    axialTilt: 0.41,
    base: "#174a68",
    accent: "#7fbf87",
    texture: "earth",
  },
  {
    id: "mars",
    name: "火星",
    code: "MAR",
    subtitle: "铁锈荒原与古老河谷",
    description: "氧化铁令地表呈红色。巨型火山、峡谷与极冠记录着一个更湿润的远古时代。",
    diameter: "6,779 km",
    year: "687 地球日",
    day: "24时 37分",
    moons: "2",
    temperature: "−63°C 均温",
    distance: 18,
    size: 0.56,
    orbitSpeed: 0.4,
    rotationSpeed: 0.39,
    axialTilt: 0.44,
    base: "#71331f",
    accent: "#cc7250",
    texture: "rust",
  },
  {
    id: "jupiter",
    name: "木星",
    code: "JOV",
    subtitle: "风暴统治的气态巨行星",
    description: "太阳系最大的行星。高速云带与大红斑构成持续数百年的巨型气象系统。",
    diameter: "139,820 km",
    year: "11.86 地球年",
    day: "9时 56分",
    moons: "95+",
    temperature: "−110°C 云顶",
    distance: 24,
    size: 2.3,
    orbitSpeed: 0.22,
    rotationSpeed: 0.72,
    axialTilt: 0.05,
    base: "#8b654c",
    accent: "#d6b28b",
    texture: "bands",
  },
  {
    id: "saturn",
    name: "土星",
    code: "SAT",
    subtitle: "冰尘编织的环世界",
    description: "壮观的主环由无数冰粒与岩屑组成。低密度的行星本体拥有柔和的金色云带。",
    diameter: "116,460 km",
    year: "29.45 地球年",
    day: "10时 42分",
    moons: "146+",
    temperature: "−140°C 云顶",
    distance: 31,
    size: 1.9,
    orbitSpeed: 0.16,
    rotationSpeed: 0.64,
    axialTilt: 0.47,
    base: "#a88c55",
    accent: "#ead69b",
    texture: "bands",
    ring: { inner: 2.3, outer: 3.7, color: "#b9a57d" },
  },
  {
    id: "uranus",
    name: "天王星",
    code: "URA",
    subtitle: "侧卧运行的冰巨星",
    description: "极端的轴倾角使它仿佛躺在轨道上滚动。19 世纪天文学家正是从它无法被完整解释的轨道偏差，推断外侧还存在一颗未知行星。",
    diameter: "50,724 km",
    year: "84 地球年",
    day: "17时 14分",
    moons: "28",
    temperature: "−195°C 云顶",
    distance: 38,
    size: 1.22,
    orbitSpeed: 0.11,
    rotationSpeed: -0.48,
    axialTilt: 1.71,
    base: "#79b8bc",
    accent: "#b9eaeb",
    texture: "ice",
    ring: { inner: 1.47, outer: 1.68, color: "#73999d" },
  },
  {
    id: "neptune",
    name: "海王星",
    code: "NEP",
    subtitle: "由数学先发现的深蓝世界",
    description: "天文学家先依据天王星的轨道扰动算出它的位置，随后在 1846 年完成观测确认。它也是第一颗在望远镜发现前就被数学预测的行星。",
    diameter: "49,244 km",
    year: "164.8 地球年",
    day: "16时 6分",
    moons: "16",
    temperature: "−200°C 云顶",
    distance: 45,
    size: 1.18,
    orbitSpeed: 0.088,
    rotationSpeed: 0.5,
    axialTilt: 0.49,
    base: "#174b9c",
    accent: "#558bea",
    texture: "ice",
  },
];

export const PLANET_BY_ID = new Map(PLANETS.map((planet) => [planet.id, planet]));
