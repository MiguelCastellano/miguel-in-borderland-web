/* Borderland web rooms. PeerJS handles standard WebRTC signaling and data channels.
   The TV owns the room. Private controls and answers only go to authenticated roles. */
(() => {
  'use strict';
  const PREFIX='miguel-borderland-v2-';
  let room='',peer=null,connection=null,connecting=null,hub=null,nextRequest=0;
  const pending=new Map(), listeners=new Set();
  function hex(bytes=24){const a=new Uint8Array(bytes);crypto.getRandomValues(a);return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');}
  function code(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',a=new Uint8Array(6);crypto.getRandomValues(a);return Array.from(a,n=>alphabet[n%alphabet.length]).join('');}
  function numberCode(length){const a=new Uint32Array(1);crypto.getRandomValues(a);return String(10**(length-1)+a[0]%(9*10**(length-1)));}
  function pageURL(role,extra={}){const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('role',role);u.searchParams.set('room',room);for(const[k,v]of Object.entries(extra))u.searchParams.set(k,v);return u.href;}
  function status(text){window.dispatchEvent(new CustomEvent('borderland-room-status',{detail:text}));}
  function response(status,data){return {status,data};}
  function validState(s){return s?.version===1&&Array.isArray(s.teams)&&s.teams.length>=3&&s.teams.length<=6&&s.teams.every(t=>typeof t==='string'&&t.length<=100)&&s.games&&typeof s.games==='object'&&!Array.isArray(s.games)&&s.scores&&typeof s.scores==='object'&&!Array.isArray(s.scores);}

  function makeHub(saved={}){
    let state=validState(saved.state)?saved.state:null,snapshot=saved.snapshot||null,interaction=saved.interaction||null;
    let answers=saved.answers||{},players=Array.isArray(saved.players)?saved.players:[],auction=saved.auction||null,locked=Boolean(saved.locked);
    const pin=saved.pin||numberCode(6),playerPin=saved.playerPin||numberCode(4),token=saved.token||hex(32);
    const attempts=new Map();
    function persist(){try{localStorage.setItem('borderland-online-hub-'+room,JSON.stringify({state,snapshot,interaction,answers,players,auction,locked,pin,playerPin,token}));}catch(e){status('La copia local está llena. Exporta una copia desde el presentador.');}}
    function authorized(options){return options?.headers?.Authorization==='Bearer '+token;}
    function normalized(name){return name.trim().normalize('NFKC').toLocaleLowerCase('es');}
    function playerFor(options){const t=options?.headers?.Authorization?.replace(/^Bearer /,'');return players.find(p=>p.token===t);}
    function teamFor(player){const index=state?.members?.findIndex(g=>g.some(n=>normalized(n)===normalized(player.name)))??-1;if(index<0)return null;const members=state.members[index],seat=members.findIndex(n=>normalized(n)===normalized(player.name)),first=members.length===3?(interaction?.rotation||0)%3:0,activeSeats=[first,(first+1)%members.length];return {index,name:state.teams[index],members,seat,active:activeSeats.includes(seat),captain:seat===first,activeSeat:activeSeats.indexOf(seat)};}
    function answerKey(player,team){return interaction?.kind==='program'?player.id:String(team.index);}
    function playerState(player){const team=teamFor(player),current=interaction?{...interaction}:null;if(current){delete current.clues;delete current.solution;}const key=team?answerKey(player,team):null;return {player:{id:player.id,name:player.name},team,interaction:current,submission:key===null?null:answers[key]||null,locked,public:snapshot?{kind:snapshot.kind,title:snapshot.title}:null,auction,progress:Object.values(answers).filter(a=>a.value!==undefined).length,total:players.filter(p=>teamFor(p)?.active).length};}
    function validate(player,team,value){const kind=interaction.kind;if(!team.active)return 'Esta prueba la juegan las otras dos personas del trío.';if(!['clock','program'].includes(kind)&&!team.captain)return 'El capitán envía la respuesta conjunta de vuestro equipo.';if(interaction.eligible&&!interaction.eligible.includes(team.index))return 'Tu equipo no decide en este turno.';if(kind==='clock'&&(team.index!==interaction.team||team.activeSeat!==interaction.seat))return 'Es el turno de otra persona.';if(kind==='number'&&(!Number.isInteger(value)||value<0||value>100))return 'Elige un entero de 0 a 100.';if(kind==='tiebreak'&&(!Number.isInteger(value)||value<0||value>1000))return 'Elige un entero de 0 a 1000.';if(kind==='quiz'&&(!Number.isInteger(value)||value<0||value>3))return 'Elige A, B, C o D.';if(kind==='vault'&&(!Number.isInteger(value)||value<0||value>5))return 'Aporta entre 0 y 5 fichas.';if(kind==='roulette'&&(!value||!Number.isInteger(value.number)||value.number<0||value.number>11||!Number.isInteger(value.stake)||value.stake<1||value.stake>3))return 'Número de 0 a 11 y apuesta de 1 a 3 fichas.';if(kind==='pact'&&!['C','T'].includes(value))return 'Elige cooperar o traicionar.';if(kind==='interval'&&(!value||!Number.isInteger(value.min)||!Number.isInteger(value.max)||value.min<0||value.max>1000||value.min>value.max))return 'Mínimo y máximo enteros, entre 0 y 1000 y en orden.';if(kind==='clock'&&(!Number.isFinite(value)||value<0||value>180))return 'Tiempo no válido.';if(kind==='program'&&(!Array.isArray(value)||value.length!==2||value.some(n=>!Number.isFinite(n)||n<20||n>10000)))return 'Completa dos intentos de reflejos.';if(kind==='auction'&&(!Number.isInteger(value)||value<1||value>(interaction.balances?.[team.index]||0)||value<=(auction?.bid||0)))return 'La puja debe superar la actual y caber en tu saldo.';return null;}
    function display(){if(snapshot)for(const listener of listeners)listener({type:'borderland-tv-state',snapshot});}
    function request(path,options={},local=false,client='local'){
      try{
        const method=options.method||'GET',input=typeof options.body==='string'?JSON.parse(options.body):options.body||{};
        if(path==='/api/room-info')return response(200,{room,playerPin,playerURL:pageURL('player',{join:playerPin}),presenterURL:pageURL('presenter')});
        if(path==='/api/setup'){if(!local)return response(403,{error:'La clave del presentador solo se muestra en la televisión.'});return response(200,{pin,playerPin,room,mobileURLs:[pageURL('presenter')],playerURLs:[pageURL('player',{join:playerPin})],tvURL:pageURL('tv')});}
        if(path==='/api/login'&&method==='POST'){const now=Date.now(),before=attempts.get(client)||{since:now,count:0},a=now-before.since>60000?{since:now,count:0}:before;attempts.set(client,a);if(++a.count>20)return response(429,{error:'Demasiados intentos. Espera un minuto.'});if(String(input.pin)!==pin)return response(401,{error:'Clave incorrecta. Consulta la clave privada en la televisión.'});return response(200,{token});}
        if(path==='/api/join'&&method==='POST'){const name=String(input.name||'').trim();if(String(input.pin)!==playerPin)return response(401,{error:'Código de jugadores incorrecto. Escanea el QR de esta sala.'});if(!name||name.length>48)return response(400,{error:'Usa un nombre de 1 a 48 caracteres.'});if(players.some(p=>normalized(p.name)===normalized(name)))return response(409,{error:'Ese nombre ya está conectado. Añade una inicial.'});if(players.length>=12)return response(400,{error:'La sala admite hasta 12 jugadores.'});const p={id:hex(8),token:hex(24),name};players.push(p);persist();return response(200,{token:p.token});}
        if(path==='/api/me'){const p=playerFor(options);return p?response(200,playerState(p)):response(401,{error:'Entra como jugador en esta sala.'});}
        if(path==='/api/answer'&&method==='POST'){const p=playerFor(options);if(!p)return response(401,{error:'Entra como jugador.'});const team=teamFor(p);if(!interaction||input.phase!==interaction.phase||!interaction.accepting||locked)return response(409,{error:'Esta ronda está cerrada o aún no ha empezado.'});if(!team)return response(409,{error:'El presentador aún no te ha asignado equipo.'});const key=answerKey(p,team),error=validate(p,team,input.action==='clock-start'?0:input.value);if(error)return response(400,{error});if(interaction.deadline&&Date.now()>interaction.deadline&&interaction.kind!=='clock')return response(409,{error:'Tiempo agotado.'});if(interaction.kind==='auction'){auction={team:team.index,name:team.name,bid:input.value};persist();return response(200,{ok:true});}if(input.action==='clock-start'){if(interaction.kind!=='clock'||answers[key])return response(409,{error:'El intento ya ha empezado.'});answers[key]={player:p.id,team:team.index,startedAt:Date.now()};persist();return response(200,{ok:true});}if(answers[key]?.value!==undefined)return response(409,{error:'Tu respuesta ya está fijada.'});if(interaction.kind==='clock'&&!answers[key]?.startedAt)return response(409,{error:'Primero inicia el intento.'});answers[key]={...answers[key],player:p.id,team:team.index,value:input.value,at:Date.now()};persist();return response(200,{ok:true});}
        if(!authorized(options))return response(401,{error:'Solo el presentador puede usar estos controles.'});
        if(path==='/api/state')return response(200,{state});
        if(path==='/api/answers')return response(200,{phase:interaction?.phase,answers,auction,locked,players:players.map(p=>({id:p.id,name:p.name}))});
        if(path==='/api/lock'&&method==='POST'){locked=true;persist();return response(200,{phase:interaction?.phase,answers,auction,players:players.map(p=>({id:p.id,name:p.name}))});}
        if(path==='/api/unlock'&&method==='POST'){locked=false;persist();return response(200,{ok:true});}
        if(path==='/api/publish'&&method==='POST'){if(!input.snapshot||!['game','lobby','scores'].includes(input.snapshot.kind)||typeof input.snapshot.html!=='string')return response(400,{error:'Pantalla no válida.'});if(input.state!==undefined&&!validState(input.state))return response(400,{error:'Partida no válida.'});if(input.interaction?.phase!==interaction?.phase){answers={};auction=null;locked=false;}interaction=input.interaction||null;snapshot=input.snapshot;if(input.state!==undefined)state=input.state;persist();display();return response(200,{ok:true});}
        return response(404,{error:'Acción no encontrada.'});
      }catch(e){return response(400,{error:'Petición no válida.'});}
    }
    persist();return {request,display};
  }
  function ensurePeerLibrary(){if(typeof Peer==='undefined')throw Error('No se pudo cargar la conexión. Recarga con internet.');}
  function startHub(requestedRoom){
    if(hub)return Promise.resolve(room);ensurePeerLibrary();room=String(requestedRoom||'').toUpperCase()||code();
    try{const u=new URL(location.href);u.searchParams.set('room',room);history.replaceState(null,'',u.href);}catch(e){}
    let saved={};try{saved=JSON.parse(localStorage.getItem('borderland-online-hub-'+room))||{};}catch(e){}
    hub=makeHub(saved);
    return new Promise((resolve,reject)=>{
      let ready=false,retries=0;const timeout=setTimeout(()=>reject(Error('No se pudo abrir la sala. Comprueba internet y vuelve a intentarlo.')),20000);
      function create(){
        const current=new Peer(PREFIX+room,{debug:0});peer=current;
        current.on('open',()=>{ready=true;clearTimeout(timeout);status('Sala '+room+' abierta');hub.display();resolve(room);});
        current.on('connection',conn=>{conn.on('data',message=>{if(!message||message.type!=='rpc'||typeof message.id!=='string'||typeof message.path!=='string')return;if(JSON.stringify(message).length>1100000)return;const reply=hub.request(message.path,message.options||{},false,conn.connectionId);try{conn.send({type:'reply',id:message.id,...reply});}catch(e){}});});
        current.on('error',error=>{if(error.type==='unavailable-id'&&!ready&&Object.keys(saved).length&&retries++<5){try{current.destroy();}catch(e){}setTimeout(create,1500);return;}const message=error.type==='unavailable-id'?'Esa sala ya tiene una televisión abierta. Usa la pestaña original o crea una sala nueva.':'No se puede conectar la sala: '+error.type;status(message);if(!ready){clearTimeout(timeout);reject(Error(message));}});
        current.on('disconnected',()=>{if(current!==peer)return;status('Reconectando la sala…');if(!current.destroyed)try{current.reconnect();}catch(e){}});
      }
      create();
    });
  }
  function connect(requestedRoom){
    if(connection?.open)return Promise.resolve(connection);if(connecting)return connecting;ensurePeerLibrary();room=String(requestedRoom||room||'').trim().toUpperCase();if(!/^[A-Z2-9]{6}$/.test(room))return Promise.reject(Error('Introduce las seis letras y números de la sala.'));
    try{if(peer&&!peer.destroyed)peer.destroy();}catch(e){}connecting=new Promise((resolve,reject)=>{let done=false;const timeout=setTimeout(()=>fail(Error('No se encuentra la sala. Mantén la televisión abierta y comprueba el código.')),20000);function fail(e){if(done)return;done=true;clearTimeout(timeout);connecting=null;try{peer?.destroy();}catch(error){}reject(e);}peer=new Peer({debug:0});peer.on('open',()=>{connection=peer.connect(PREFIX+room,{reliable:true,serialization:'json'});const ownConnection=connection;connection.on('open',()=>{if(done)return;done=true;clearTimeout(timeout);connecting=null;status('Conectado a la sala '+room);resolve(connection);});connection.on('data',message=>{if(message?.type==='reply'&&pending.has(message.id)){const task=pending.get(message.id);pending.delete(message.id);clearTimeout(task.timeout);task.resolve(message);}});connection.on('close',()=>{if(connection!==ownConnection)return;status('Conexión interrumpida. Reconectando…');for(const task of pending.values()){clearTimeout(task.timeout);task.reject(Error('La sala se ha desconectado. Se reintentará.'));}pending.clear();connection=null;connecting=null;});connection.on('error',fail);});peer.on('error',error=>{const e=Error(error.type==='peer-unavailable'?'La sala todavía no está abierta en la televisión.':'No se pudo conectar: '+error.type);if(!done)fail(e);else status(e.message);});});return connecting;
  }
  async function request(path,options={}){
    if(hub)return hub.request(path,options,true);
    const conn=await connect(new URLSearchParams(location.search).get('room'));
    const id=String(++nextRequest)+'-'+Date.now();return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{pending.delete(id);reject(Error('La televisión no responde. Se reintentará.'));},12000);pending.set(id,{resolve,reject,timeout});try{conn.send({type:'rpc',id,path,options:{method:options.method||'GET',headers:options.headers||{},body:options.body}});}catch(e){pending.delete(id);clearTimeout(timeout);reject(e);}});
  }
  window.BorderlandOnline={startHub,connect,request,pageURL,get room(){return room;},onDisplay(fn){listeners.add(fn);return()=>listeners.delete(fn);},qr(element,text,size=200){if(typeof QRCode==='undefined'){element.textContent='QR no disponible. Usa el enlace.';return;}element.textContent='';new QRCode(element,{text,width:size,height:size,colorDark:'#101114',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});}};
})();
