Game.helicopter = {
  speed: 42,
  turn: 1.34,
  ceiling: 185,
  rounds: 140,
  missiles: 3,
  build({ body, box, tube, blade, tailBlade }) {
    body("olive", 2.6, 2.4, 5, 0, 0.2, 0);
    body("glass", 2.44, 1.82, 3, 0, 0.46, 1.24);
    body("dark", 0.095, 1.88, 3.06, 0, 0.47, 1.24);
    body("olive", 2.53, 1.9, 0.14, 0, 0.46, 1.26);
    body("dark", 2.49, 0.1, 3.06, 0, 0.39, 1.24);
    body("dark", 0.66, 0.61, 0.6, 0, -0.57, 2.12);
    body("glass", 0.31, 0.27, 0.18, 0, -0.57, 2.41);
    tailBlade("dark", 0.09, 2.08, 0.12, 0, 0, 0);
    tailBlade("dark", 0.09, 0.12, 2.08, 0, 0, 0);
    for (const z of [-6.31, -6.07]) tube("paint", 0.47, 0.49, 0.12, 0, 0.48, z, Math.PI / 2);
    tube("olive", 0.34, 1, 6, 0, 0.48, -4.2, Math.PI / 2);
    box("olive", 0.22, 2.35, 0.85, 0, 1.1, -6.8);
    box("dark", 2.9, 0.12, 0.7, 0, 0.8, -6.05);
    tube("dark", 0.15, 0.18, 1, 0, 1.62, 0);
    blade("dark", 12, 0.065, 0.22, 0, 2, 0);
    blade("dark", 0.22, 0.065, 12, 0, 2, 0);
    for (const s of [-1, 1]) {
      // Cockpit sill, door seams, powerplant intakes and skid steps.
      box("olive",.09,1.24,1.35,s*1.19,.19,-.25);
      box("dark",.052,.74,1.04,s*1.235,.5,-.17);
      box("paint",.045,.054,.42,s*1.246,-.24,-.11);
      for(let j=0;j<6;j++)box("dark",.052,.12,.035,s*1.18,.39,-.97-.069*j,-.21);
      tube("olive",.578,.578,.23,s*.68,1.02,.59,Math.PI/2);
      tube("dark",.434,.434,.05,s*.68,1.02,.702,Math.PI/2);
      for(const z of [-1,1])box("dark",.42,.06,.25,s*1.24,-.98,z);
      for(let j=0;j<6;j++){
        const angle=j*Math.PI/3;
        tube("grey",.087,.087,.045,s*1.7+.165*Math.sin(angle),-.22+.165*Math.cos(angle),.755,Math.PI/2);
      }
      blade("paint",.32,.071,.224,s*5.8,2,0);
      blade("paint",.224,.071,.32,0,2,s*5.8);
      box("glass", 0.08, 0.58, 0.85, s * 1.24, 0.51, -0.18);
      box("dark", 0.06, 0.12, 0.49, s * 1.28, 0.04, -0.23);
      box("red", 0.15, 0.1, 0.21, s * 2.02, 0.04, -0.2);
      for (const z of [-0.7, -0.52, -0.34]) box("dark", 0.07, 0.12, 0.08, s * 1.22, 0.09, z);
      tube("dark", 0.48, 0.56, 2.6, 0.68 * s, 1.02, -0.63, Math.PI / 2);
      tube("dark", 0.14, 0.14, 4.3, s * 1.18, -1.31, 0, Math.PI / 2);
      for (const z of [-1, 1]) box("olive", 0.12, 0.91, 0.14, s * 1.11, -0.95, z);
      box("olive", 1.4, 0.16, 1, s * 1.35, 0, -0.25);
      tube("dark", 0.54, 0.54, 1.7, s * 1.7, -0.22, -0.1, Math.PI / 2);
    }
    tube("olive",.6,.8,.29,0,1.45,-.07);
    tube("dark",.49,.49,.17,0,2,0);
    tube("dark",.046,.046,1.07,0,1.36,-3.98,-.36);
    tube("dark", 0.12, 0.15, 1.6, 0, -0.56, 2.18, Math.PI / 2);
  },
};
