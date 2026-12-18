// Valores por defecto del juego. El administrador puede sobrescribirlos desde el panel
// (se guardan en Firestore, documento config/game).
export const DEFAULTS = {
  trainerReward: 500,   // dinero al vencer a un entrenador normal
  startMoney: 500,      // dinero inicial = lo que da un entrenador normal
  gymReward: 2500,      // dinero al ganar un gimnasio (si pierdes, se resta lo mismo)
  shinyOdds: 4096,      // 1 entre N
  startLevel: 5,
  turnSeconds: 300,     // 5 minutos por turno en combate con tiempo
  gymLoss: 1000,        // multa al perder contra un líder de gimnasio (se devuelve si ganas)
  eggMinutes: 10,       // minutos entre huevos en la guardería
  dittoPrice: 2000, shinyDittoPrice: 20000,
  relearnCost: 300, ivRerollBase: 1000, ivLockExtra: 1500,
  prices: {},           // precios personalizados por objeto, p. ej. {"poke-ball": 80}
};

export const STARTERS = [
  { gen: 1, region: "Kanto", ids: [1, 4, 7] },
  { gen: 2, region: "Johto", ids: [152, 155, 158] },
  { gen: 3, region: "Hoenn", ids: [252, 255, 258] },
  { gen: 4, region: "Sinnoh", ids: [387, 390, 393] },
  { gen: 5, region: "Teselia", ids: [495, 498, 501] },
  { gen: 6, region: "Kalos", ids: [650, 653, 656] },
  { gen: 7, region: "Alola", ids: [722, 725, 728] },
  { gen: 8, region: "Galar", ids: [810, 813, 816] },
  { gen: 9, region: "Paldea", ids: [906, 909, 912] },
];
