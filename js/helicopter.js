Game.helicopter = {
  speed: 42,
  turn: 1.34,
  ceiling: 185,
  rounds: 140,
  missiles: 3,
  build({body,box,tube,panel,loft,strut,rotor,tail}) {
    const axial=Math.PI/2;
    // Broad, flat-sided cabin, a stepped cockpit and a rising tail boom.
    loft("olive",[
      [-7.14,.93,.02,.02],[-6.82,.92,.15,.18],[-4,.64,.26,.3],
      [-2.85,.46,.53,.51],[-2.15,.22,.95,.76],[-1.53,.16,1.09,.98],
      [-.9,.15,1.14,1.06],[.96,.15,1.14,1.06],[1.85,.09,1.04,.93],
      [2.62,-.09,.78,.61],[3.05,-.19,.42,.38],[3.22,-.21,.01,.01]
    ],.61);
    panel("olive",[[0,.7,-6.14],[0,2.36,-6.86],[0,2.34,-7.38],[0,.13,-6.99]],[.17,0,0]);
    box("paint",.2,.12,.6,0,2.22,-7.09);
    for(const z of [-5.48,-5.78])tube("paint",.57,.57,.115,0,.79,z,axial);
    for(const s of [-1,1]){
      panel("olive",[[s*.04,.86,-5.42],[s*1.73,.93,-5.82],[s*1.72,.93,-6.24],[s*.04,.86,-6.08]],[0,.09,0]);
      // Windshield and quarter glass set on a continuous sloping frame.
      const panes=[
        [[.04,1.228,1.15],[.78,1.123,1.25],[.74,.31,2.74],[.04,.34,2.94]],
        [[.84,1.09,1.24],[1.119,.87,.94],[1.14,.23,1.76],[.8,.28,2.68]],
        [[1.163,.93,-.12],[1.15,.931,.83],[1.2,.14,1.24],[1.168,.14,-.12]],
        ...[-1.51,-.85].map(z=>[[1.145,.865,z],[1.15,.865,z+.56],[1.17,.21,z+.56],[1.17,.21,z]])
      ];
      for(const pane of panes){
        const pts=pane.map(([x,y,z])=>[x*s,y,z]);
        panel("glass",pts,[.024*s,.012,.015]);
        pts.forEach((q,i)=>strut("dark",q,pts[(i+1)%4],.035));
      }
      for(const z of [-1.53,-.2,.87])box("dark",.026,1.3,.025,1.144*s,.17,z);
      for(const z of [-1.19,.12])box("steel",.058,.052,.22,s*1.16,.025,z);
      box("sand",.035,.095,1.87,s*1.144,-.17,-.44);
      box("dark",.04,.055,1.48,s*1.13,-.32,-.46);
      // Engine housings, intake lips, turbine vanes and exhaust sleeves.
      loft("olive",[[-2.58,1,.24,.25,s*.58],[-1.8,1.14,.43,.41,s*.59],
        [.41,1.22,.39,.36,s*.59],[.89,1.21,.29,.28,s*.59]],.78,16);
      tube("steel",.58,.63,.18,s*.59,1.21,.91,axial);
      tube("rubber",.5,.5,.03,s*.59,1.21,1.011,axial);
      for(let k=-2;k<3;k++)box("steel",.016,.36,.03,s*.59+k*.078,1.21,1.035);
      tube("steel",.51,.47,.55,s*.58,1,-2.59,axial);
      tube("rubber",.39,.39,.04,s*.58,1,-2.865,axial);
      for(let j=0;j<7;j++)box("dark",.075,.24,.056,s*.99,1.13,-1.41+j*.124,-.25);
      // Angled skid supports and curved runners.
      for(const z of [-1.26,1.22]){
        strut("steel",[s*.67,-.56,z],[s*1.29,-1.414,z-.18],.067);
        strut("dark",[s*.7,-.6,z+.26],[s*1.27,-1.39,z-.18],.037);
      }
      strut("dark",[s*1.29,-1.423,-2.2],[s*1.29,-1.423,1.9],.078);
      strut("dark",[s*1.29,-1.423,1.9],[s*1.29,-1.28,2.28],.078);
      panel("olive",[[s*.93,-.11,.09],[s*2.31,-.18,-.2],[s*2.31,-.18,-.82],[s*.95,-.11,-1.15]],[0,.13,0]);
      box("red",.08,.1,.24,s*2.31,-.18,-.34);
      tube("dark",.55,.55,1.62,s*1.85,-.47,-.28,axial);
      for(const z of [-.95,.36])tube("steel",.58,.58,.077,s*1.85,-.47,z,axial);
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3;
        tube("rubber",.123,.123,.05,s*1.85+.166*Math.sin(a),-.47+.166*Math.cos(a),.543,axial);
      }
    }
    body("dark",.66,.58,.68,0,-.71,2.48);
    body("glass",.32,.28,.14,0,-.72,2.79);
    tube("dark",.084,.118,1.47,0,-.83,2.76,axial);
    tube("olive",.43,.74,.42,0,1.37,-.1);
    tube("steel",.17,.19,.57,0,1.72,0);
    tube("dark",.67,.58,.18,0,1.99,0);
    strut("dark",[-.13,1.37,-6.78],[.34,1.37,-6.78],.094);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      const blade=(r,w)=>[r*Math.cos(a)-w*Math.sin(a),2.04-.013*r,r*Math.sin(a)+w*Math.cos(a)];
      strut("steel",blade(.08,0),blade(1,0),.065,rotor);
      panel("dark",[blade(.74,-.17),blade(6.14,-.1),blade(6.14,.15),blade(.74,.19)],[0,.05,0],rotor);
      panel("paint",[blade(6.14,-.1),blade(6.42,-.06),blade(6.42,.17),blade(6.14,.15)],[0,.05,0],rotor);
      const tip=(r,w)=>[0,r*Math.cos(a)-w*Math.sin(a),r*Math.sin(a)+w*Math.cos(a)];
      panel("dark",[tip(0,-.07),tip(1,-.04),tip(1,.08),tip(0,.07)],[.04,0,0],tail);
      panel("red",[tip(1,-.04),tip(1.12,-.04),tip(1.12,.08),tip(1,.08)],[.04,0,0],tail);
    }
  },
};
