// Run before the engine so install events are captured even during world setup.
(() => {
  const root=document.documentElement;
  const help=document.getElementById("appHelp");
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
  const standalone=()=>navigator.standalone || matchMedia("(display-mode: standalone)").matches ||
    (matchMedia("(display-mode: fullscreen)").matches && !fullscreen());
  const fullscreen=()=>document.fullscreenElement || document.webkitFullscreenElement;
  const request=root.requestFullscreen || root.webkitRequestFullscreen;
  const exit=document.exitFullscreen || document.webkitExitFullscreen;
  const installs=document.querySelectorAll("[data-install]");
  let offer, installed=!!standalone(), attempted=false;
  function notice(title,body){
    document.getElementById("appTitle").textContent=title;
    document.getElementById("appText").textContent=body;
    if(!help.open)help.showModal();
  }
  function refresh(){
    for(const button of document.querySelectorAll("[data-screen]")){
      const label=fullscreen()?"Exit fullscreen":"Fullscreen";
      button.title=label;
      button.setAttribute("aria-label",label);
      button.setAttribute("aria-pressed",String(!!fullscreen()));
      button.hidden=!!(installed && standalone() && matchMedia("(display-mode: fullscreen)").matches);
      if(!button.querySelector("svg"))button.textContent=label.toUpperCase();
    }
    for(const button of installs)button.hidden=installed;
  }
  async function toggle(manual){
    attempted=true;
    try{
      if(fullscreen()){
        if(manual)await exit.call(document);
        return;
      }
      if(!request)throw Error("Fullscreen unavailable");
      await request.call(root,{navigationUI:"hide"});
      if(fullscreen() && navigator.maxTouchPoints && screen.orientation?.lock){
        try{await screen.orientation.lock("landscape");}catch{}
      }
    }catch{
      if(manual)notice("Fullscreen unavailable",ios ?
        "Open in Safari, tap Share, then Add to Home Screen. Launch from the new icon for a larger view." :
        "Open the game directly in a browser tab and allow fullscreen. You can also use your browser’s fullscreen command.");
    }
  }
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-screen]"))return void toggle(true);
    // A plain navigation has no user activation. Honor exit until the next launch.
    if(!attempted && !standalone() && request &&
      (e.target.closest("#deploy,[data-team]") || (e.target.closest("#brief")&&!e.target.closest("button")))){
      toggle(false);
    }
  });
  for(const event of ["fullscreenchange","webkitfullscreenchange"]){
    document.addEventListener(event,()=>{
      refresh();
      if(!fullscreen() && navigator.maxTouchPoints){try{screen.orientation?.unlock?.();}catch{}}
      requestAnimationFrame(()=>window.Game?.engine?.resize());
    });
  }
  window.addEventListener("beforeinstallprompt",e=>{
    e.preventDefault();offer=e;
  });
  window.addEventListener("appinstalled",()=>{
    installed=true;offer=null;refresh();
    if(help.open)help.close();
  });
  for(const button of installs)button.onclick=async()=>{
    if(offer){
      const prompt=offer;offer=null;
      try{
        await prompt.prompt();
        await prompt.userChoice;
        return;
      }catch{} // Browser may have expired the saved prompt.
    }
    const instructions=ios ?
      "In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown and tap Add." :
      /Android/.test(navigator.userAgent) ?
      "In Chrome, open the ⋮ menu, choose Install app or Add to Home screen and confirm." :
      "Use the install icon in the address bar or the Install app command in Chrome or Edge.";
    notice("Install Last Advantage",!window.isSecureContext ?
      "Open the HTTPS version of this game to install it. An ordinary HTTP address on your local network only supports browser play and ZIP downloads." :
      instructions+" If it’s missing, open this page directly in the browser or check whether the game is already installed.");
  };
  refresh();
  document.addEventListener("DOMContentLoaded",refresh);
  if(window.isSecureContext && "serviceWorker" in navigator){
    window.addEventListener("load",()=>{
      navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"})
        .catch(e=>console.warn("Offline play unavailable",e));
    });
  }
  const download=document.getElementById("downloadGame");
  download.onclick=async()=>{
    download.disabled=true;
    const label=download.querySelector("span");
    try{
      const zip=await window.gameArchive(n=>label.textContent=n+"%");
      const link=document.createElement("a");
      link.href=URL.createObjectURL(zip);
      link.download="Last-Advantage.zip";
      document.body.append(link);
      link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    }catch(e){
      console.warn(e);
      notice("Download interrupted","Reconnect and try again. Keep this tab open until the ZIP finishes preparing.");
    }finally{download.disabled=false;label.textContent="ZIP";}
  };
})();
