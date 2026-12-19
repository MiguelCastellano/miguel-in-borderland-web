/* Borderland web rooms. PeerJS handles standard WebRTC signaling and data channels.
   The TV owns the room. Private controls and answers only go to authenticated roles. */
(() => {
  'use strict';
  const PREFIX='miguel-borderland-v2-';
  let room='',peer=null,connection=null,connecting=null,hub=null,nextRequest=0;
  let relayEndpoint='',relayProblem='',iceCache=null;
  const relayStorageKey=()=> 'borderland-relay:'+String(new URLSearchParams(location.search).get('room')||room||'');
  function validateRelayEndpoint(value){const u=new URL(String(value||'').trim());if(u.protocol!=='https:'||!u.hostname.endsWith('.metered.live')||u.pathname!=='/api/v1/turn/credentials'||!u.searchParams.get('apiKey')||u.username||u.password||u.href.length>1500)throw Error('Pega el enlace de una credencial TURN de tu aplicación Metered.');return u.href;}
  try{const hash=new URLSearchParams(location.hash.slice(1)),incoming=hash.get('relay');if(incoming){relayEndpoint=validateRelayEndpoint(incoming);try{sessionStorage.setItem(relayStorageKey(),relayEndpoint);}catch(e){}const clean=new URL(location.href);clean.hash='';history.replaceState(null,'',clean.href);}else{try{const saved=sessionStorage.getItem(relayStorageKey());if(saved)relayEndpoint=validateRelayEndpoint(saved);}catch(e){}}}catch(e){relayProblem=e.message;}
  function validateIceServers(value){if(!Array.isArray(value)||!value.length||value.length>20)throw Error('El servicio no devolvió servidores de conexión válidos.');const result=value.map(server=>{const urls=Array.isArray(server.urls)?server.urls:[server.urls];if(!urls.length||urls.some(url=>typeof url!=='string'||!/^(stun|stuns|turn|turns):[a-z0-9.-]+(?::[0-9]+)?(?:\?transport=(?:udp|tcp))?$/i.test(url)))throw Error('El servicio devolvió una dirección de conexión no válida.');if(server.username!==undefined&&typeof server.username!=='string'||server.credential!==undefined&&typeof server.credential!=='string')throw Error('El servicio devolvió credenciales no válidas.');return {urls:server.urls,...(server.username!==undefined?{username:server.username}:{}),...(server.credential!==undefined?{credential:server.credential}:{})};});if(!result.some(server=>(Array.isArray(server.urls)?server.urls:[server.urls]).some(url=>/^turns?:/i.test(url))))throw Error('La configuración necesita servidores TURN de retransmisión.');return result;}
  async function fetchIceServers(endpoint){const url=validateRelayEndpoint(endpoint);const response=await fetch(url,{mode:'cors',credentials:'omit',cache:'no-store'});if(!response.ok)throw Error('El servicio de retransmisión no aceptó la credencial. Revisa su estado y su cuota.');return validateIceServers(await response.json());}
  async function peerOptions(){if(relayProblem)throw Error(relayProblem);if(!relayEndpoint)return {debug:0};if(!iceCache||Date.now()-iceCache.at>300000)iceCache={at:Date.now(),servers:await fetchIceServers(relayEndpoint)};return {debug:0,config:{iceServers:iceCache.servers}};}
  async function testRelayEndpoint(endpoint){const servers=await fetchIceServers(endpoint),pc=new RTCPeerConnection({iceServers:servers,iceTransportPolicy:'relay'});let available=false;try{return await new Promise(async(resolve,reject)=>{let complete=false;const finish=()=>{if(complete)return;complete=true;clearTimeout(timeout);resolve({available,secureTransport:servers.some(s=>(Array.isArray(s.urls)?s.urls:[s.urls]).some(u=>u.startsWith('turns:')))});},timeout=setTimeout(finish,12000);pc.onicecandidate=event=>{if(event.candidate?.type==='relay'){available=true;finish();}};pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')finish();};try{pc.createDataChannel('connection-check');await pc.setLocalDescription(await pc.createOffer());}catch(e){clearTimeout(timeout);reject(Error('Este navegador no pudo probar la conexión. Usa una versión actual de Chrome o Safari.'));}});}finally{pc.close();}}
  function relayReloadURL(endpoint){const validated=validateRelayEndpoint(endpoint),u=new URL(location.href);u.hash=new URLSearchParams({relay:validated}).toString();return u.href;}
  const pending=new Map(), listeners=new Set();
  function hex(bytes=24){const a=new Uint8Array(bytes);crypto.getRandomValues(a);return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');}
  function code(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',a=new Uint8Array(6);crypto.getRandomValues(a);return Array.from(a,n=>alphabet[n%alphabet.length]).join('');}
  function numberCode(length){const a=new Uint32Array(1);crypto.getRandomValues(a);return String(10**(length-1)+a[0]%(9*10**(length-1)));}
  function pageURL(role,extra={}){const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('role',role);u.searchParams.set('room',room);u.searchParams.set('v','20261219-audit-fixes-2');for(const[k,v]of Object.entries(extra))u.searchParams.set(k,v);if(relayEndpoint)u.hash=new URLSearchParams({relay:relayEndpoint}).toString();return u.href;}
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
    function playerPublicView(team){if(!snapshot)return null;const v=snapshot.playerView,f=v?.feedback,own=team?f?.teams?.[team.index]:null;return {kind:snapshot.kind,title:snapshot.title,playerView:v?{standings:v.standings,completed:v.completed,winner:v.winner,feedback:own?{...own,label:f.label,explanation:f.explanation,gameId:f.gameId,round:f.round}:null}:null};}
    function playerState(player){const team=teamFor(player),current=interaction?{...interaction}:null;if(current){delete current.clues;delete current.solution;}const key=team?answerKey(player,team):null;return {serverNow:Date.now(),player:{id:player.id,name:player.name},team,interaction:current,submission:key===null?null:answers[key]||null,locked,public:playerPublicView(team),auction,progress:Object.values(answers).filter(a=>a.value!==undefined).length,total:players.filter(p=>teamFor(p)?.active).length};}
    function validate(player,team,value){const kind=interaction.kind;if(!team.active)return 'Esta prueba la juegan las otras dos personas del trío.';if(!['clock','program'].includes(kind)&&!team.captain)return 'El capitán envía la respuesta conjunta de vuestro equipo.';if(interaction.eligible&&!interaction.eligible.includes(team.index))return 'Tu equipo no decide en este turno.';if(kind==='clock'&&(team.index!==interaction.team||team.activeSeat!==interaction.seat))return 'Es el turno de otra persona.';if(kind==='duel'&&(!Number.isInteger(value)||value<1||value>3||value+(interaction.board||0)>21))return 'Suma 1, 2 o 3 sin superar 21.';if(kind==='eventbet'&&typeof value!=='boolean')return 'Elige arriesgar o jugar normal.';if(kind==='price'&&(!Number.isInteger(value)||value<1||value>10))return 'Elige un precio entero de 1 a 10.';if(kind==='conquest'&&(!Array.isArray(value)||value.length!==3||value.some(n=>!Number.isInteger(n)||n<0||n>100)||value.reduce((a,b)=>a+b,0)!==100))return 'Reparte exactamente 100 unidades en tres enteros de 0 a 100.';if(kind==='doors'&&(!Number.isInteger(value)||value<0||value>3))return 'Elige una puerta: A, B, C o D.';if(kind==='number'&&(!Number.isInteger(value)||value<0||value>100))return 'Elige un entero de 0 a 100.';if(kind==='tiebreak'&&(!Number.isInteger(value)||value<0||value>1000))return 'Elige un entero de 0 a 1000.';if(kind==='quiz'&&(!Number.isInteger(value)||value<0||value>3))return 'Elige A, B, C o D.';if(kind==='vault'&&(!Number.isInteger(value)||value<0||value>5))return 'Aporta entre 0 y 5 fichas.';if(kind==='roulette'&&(!value||!Number.isInteger(value.number)||value.number<0||value.number>11||!Number.isInteger(value.stake)||value.stake<1||value.stake>3))return 'Número de 0 a 11 y apuesta de 1 a 3 fichas.';if(kind==='pact'&&!['C','T'].includes(value))return 'Elige cooperar o traicionar.';if(kind==='interval'&&(!value||!Number.isInteger(value.min)||!Number.isInteger(value.max)||value.min<0||value.max>1000||value.min>value.max))return 'Mínimo y máximo enteros, entre 0 y 1000 y en orden.';if(kind==='clock'&&(!Number.isFinite(value)||value<0||value>180))return 'Tiempo no válido.';if(kind==='program'&&(!Array.isArray(value)||value.length!==2||value.some(n=>!Number.isFinite(n)||n<20||n>10000)))return 'Completa dos intentos de reflejos.';if(kind==='auction'&&(!Number.isInteger(value)||value<1||value>(interaction.balances?.[team.index]||0)||value<=(auction?.bid||0)))return 'La puja debe superar la actual y caber en tu saldo.';return null;}
    function display(){if(snapshot)for(const listener of listeners)listener({type:'borderland-tv-state',snapshot});}
    function request(path,options={},local=false,client='local'){
      try{
        const method=options.method||'GET',input=typeof options.body==='string'?JSON.parse(options.body):options.body||{};
        if(path==='/api/room-info')return response(200,{room,playerPin,playerURL:pageURL('player',{join:playerPin}),presenterURL:pageURL('presenter')});
        if(path==='/api/setup'){if(!local)return response(403,{error:'La clave del presentador solo se muestra en la televisión.'});return response(200,{pin,playerPin,room,mobileURLs:[pageURL('presenter')],playerURLs:[pageURL('player',{join:playerPin})],tvURL:pageURL('tv')});}
        if(path==='/api/login'&&method==='POST'){const now=Date.now(),before=attempts.get(client)||{since:now,count:0},a=now-before.since>60000?{since:now,count:0}:before;attempts.set(client,a);if(++a.count>20)return response(429,{error:'Demasiados intentos. Espera un minuto.'});if(String(input.pin)!==pin)return response(401,{error:'Clave incorrecta. Consulta la clave privada en la televisión.'});return response(200,{token});}
        if(path==='/api/join'&&method==='POST'){const name=String(input.name||'').trim();if(String(input.pin)!==playerPin)return response(401,{error:'Código de jugadores incorrecto. Escanea el QR de esta sala.'});if(!name||name.length>48)return response(400,{error:'Usa un nombre de 1 a 48 caracteres.'});const nonce=input.joinNonce;if(nonce!==undefined&&!/^[a-f0-9]{32}$/.test(nonce))return response(400,{error:'Solicitud de registro no válida. Recarga el móvil.'});const existing=nonce&&players.find(p=>p.joinNonce===nonce&&normalized(p.name)===normalized(name));if(existing)return response(200,{token:existing.token});if(players.some(p=>normalized(p.name)===normalized(name)))return response(409,{error:'Ese nombre ya está conectado. Añade una inicial.'});if(players.length>=12)return response(400,{error:'La sala admite hasta 12 jugadores.'});const p={id:hex(8),token:hex(24),name,...(nonce?{joinNonce:nonce}:{})};players.push(p);persist();return response(200,{token:p.token});}
        if(path==='/api/me'){const p=playerFor(options);return p?response(200,playerState(p)):response(401,{error:'Entra como jugador en esta sala.'});}
        if(path==='/api/leave'&&method==='POST'){const p=playerFor(options);if(!p)return response(401,{error:'Ese jugador ya no está en la sala. Vuelve a entrar con tu nombre.'});players=players.filter(x=>x!==p);persist();return response(200,{ok:true});}
        if(path==='/api/answer'&&method==='POST'){const p=playerFor(options);if(!p)return response(401,{error:'Entra como jugador.'});const team=teamFor(p);if(!interaction||input.phase!==interaction.phase||!interaction.accepting||locked)return response(409,{error:'Esta ronda está cerrada o aún no ha empezado.'});if(!team)return response(409,{error:'El presentador aún no te ha asignado equipo.'});const key=answerKey(p,team),error=validate(p,team,input.action==='clock-start'?0:input.value);if(error)return response(400,{error});if(interaction.deadline&&Date.now()>interaction.deadline&&interaction.kind!=='clock')return response(409,{error:'Tiempo agotado.'});if(interaction.kind==='auction'){auction={team:team.index,name:team.name,bid:input.value};persist();return response(200,{ok:true});}if(input.action==='clock-start'){if(interaction.kind!=='clock'||answers[key])return response(409,{error:'El intento ya ha empezado.'});answers[key]={player:p.id,team:team.index,startedAt:Date.now()};persist();return response(200,{ok:true});}if(answers[key]?.value!==undefined)return response(409,{error:'Tu respuesta ya está fijada.'});if(interaction.kind==='clock'&&!answers[key]?.startedAt)return response(409,{error:'Primero inicia el intento.'});answers[key]={...answers[key],player:p.id,team:team.index,value:input.value,at:Date.now()};persist();return response(200,{ok:true});}
        if(!authorized(options))return response(401,{error:'Solo el presentador puede usar estos controles.'});
        if(path==='/api/state')return response(200,{state});
        if(path==='/api/answers')return response(200,{phase:interaction?.phase,answers,auction,locked,players:players.map(p=>({id:p.id,name:p.name}))});
        if(path==='/api/lock'&&method==='POST'){locked=true;persist();return response(200,{phase:interaction?.phase,answers,auction,players:players.map(p=>({id:p.id,name:p.name}))});}
        if(path==='/api/unlock'&&method==='POST'){locked=false;persist();return response(200,{ok:true});}
        if(path==='/api/publish'&&method==='POST'){if(!input.snapshot||!['game','lobby','scores'].includes(input.snapshot.kind)||typeof input.snapshot.html!=='string')return response(400,{error:'Pantalla no válida.'});if(input.state!==undefined&&!validState(input.state))return response(400,{error:'Partida no válida.'});if(input.interaction?.phase!==interaction?.phase){answers={};auction=null;locked=false;}if(input.state!==undefined&&(Number(input.state.stateRev)||0)<(Number(state?.stateRev)||0))return response(409,{error:'Hay una partida más reciente en la sala. Recarga el presentador para retomarla sin perder cambios.'});interaction=input.interaction||null;snapshot=input.snapshot;if(input.state!==undefined)state=input.state;persist();display();return response(200,{ok:true});}
        return response(404,{error:'Acción no encontrada.'});
      }catch(e){return response(400,{error:'Petición no válida.'});}
    }
    persist();return {request,display};
  }
  function readableConnectionError(error){const text=String(error?.message||error||'');if(error?.type==='webrtc'||/negotiation|ice|connection.*failed/i.test(text))return Error(relayEndpoint?'No se pudo conectar con el servicio de retransmisión configurado. Comprueba que la credencial sigue activa, escanea de nuevo el QR de la sala y vuelve a intentarlo.':'No se pudo establecer la conexión entre el móvil y la televisión. Mantén la televisión abierta, escanea de nuevo el QR de la sala y, si sigue fallando, prueba a cambiar de red en el móvil o configura un servicio de retransmisión.');return error instanceof Error?error:Error(text||'No se pudo conectar con la televisión. Mantén la televisión abierta y vuelve a intentarlo.');}
  function ensurePeerLibrary(){if(typeof Peer==='undefined')throw Error('No se pudo cargar la conexión. Recarga con internet.');}
  /* ---- Resilient connection layer -------------------------------------
     Client: automatic reconnection with growing backoff (1s -> 15s cap),
     no retry limit while the page stays open, ping/pong heartbeat in both
     directions, immediate retry when the tab returns to the foreground or
     the network comes back. Hub: recovers its room id with retries for at
     least 90s, reconnects to the broker, and prunes dead connections.
     Events from superseded peers/connections are ignored via a generation
     token, so an old socket can never tear down a newer one. */
  let mode=null; /* 'hub' | 'client' | null */
  let clientGeneration=0,hubGeneration=0,droppedGeneration=-1;
  let reconnectTimer=null,reconnectAttempt=0,reconnectWanted=false,lastClientRoom='';
  let heartbeatTimer=null,lastActivityAt=0,graceTimer=null,graceExpired=false;
  let hubPeerOpen=false,hubStarting=null,hubRetryTimer=null,hubBrokerTimer=null,hubBrokerAttempt=0;
  let clientBrokerTimer=null,clientBrokerAttempt=0;
  let wakeLock=null;
  const connectionWaiters=new Set();
  const hubConnections=new Map();
  let hubHeartbeatTimer=null;

  function backoffDelay(attempt,cap=15000){return Math.min(cap,1000*(2**Math.max(0,attempt-1)));}
  function currentRole(){try{return new URLSearchParams(location.search).get('role')||'';}catch(e){return '';}}
  function connectionState(){
    if(mode==='hub')return hubPeerOpen?'hub':(hubStarting||hubRetryTimer||hubBrokerTimer||peer)?'reconnecting':'disconnected';
    if(connection?.open)return 'connected';
    if(connecting||reconnectTimer||(mode==='client'&&reconnectWanted))return 'reconnecting';
    return 'disconnected';
  }
  async function requestWakeLock(){
    try{
      if(wakeLock||typeof navigator==='undefined'||!navigator.wakeLock?.request)return;
      if(typeof document!=='undefined'&&document.visibilityState&&document.visibilityState!=='visible')return;
      wakeLock=await navigator.wakeLock.request('screen');
      wakeLock?.addEventListener?.('release',()=>{wakeLock=null;});
    }catch(e){wakeLock=null;}
  }
  function maybeWakeLock(){if(mode==='hub'||currentRole()==='presenter'||currentRole()==='tv')requestWakeLock();}

  function notifyConnectionWaiters(conn){
    for(const waiter of [...connectionWaiters]){connectionWaiters.delete(waiter);clearTimeout(waiter.timer);waiter.resolve(conn);}
  }
  function failConnectionWaiters(error){
    for(const waiter of [...connectionWaiters]){connectionWaiters.delete(waiter);clearTimeout(waiter.timer);waiter.reject(error);}
  }
  function waitForConnection(timeoutMs){
    if(connection?.open)return Promise.resolve(connection);
    if(!connecting&&!reconnectTimer)attemptConnect().catch(()=>{});
    return new Promise((resolve,reject)=>{
      const waiter={resolve,reject,timer:null};
      waiter.timer=setTimeout(()=>{
        connectionWaiters.delete(waiter);
        reject(Error('No se pudo conectar con la sala en '+Math.round(timeoutMs/1000)+' segundos. Seguimos reintentando en segundo plano: comprueba que la televisión sigue abierta con esta sala y vuelve a intentarlo.'));
      },timeoutMs);
      connectionWaiters.add(waiter);
    });
  }

  function enterReconnecting(){
    if(!graceExpired)status('🟠 Reconectando…');
    if(!graceTimer&&!graceExpired){
      graceTimer=setTimeout(()=>{
        graceTimer=null;graceExpired=true;
        if(!connection?.open)status('Sin conexión con la sala todavía. Seguimos reintentando automáticamente; mantén la televisión abierta o pulsa Reconectar.');
      },8000);
    }
  }
  function clearGrace(){if(graceTimer){clearTimeout(graceTimer);graceTimer=null;}graceExpired=false;}
  function scheduleReconnect(){
    if(!reconnectWanted||reconnectTimer||connecting||connection?.open)return;
    reconnectAttempt++;
    const delay=backoffDelay(reconnectAttempt);
    reconnectTimer=setTimeout(()=>{reconnectTimer=null;attemptConnect().catch(()=>{});},delay);
  }
  function stopClientHeartbeat(){if(heartbeatTimer){clearInterval(heartbeatTimer);heartbeatTimer=null;}}
  function startClientHeartbeat(gen,conn){
    stopClientHeartbeat();lastActivityAt=Date.now();
    heartbeatTimer=setInterval(()=>{
      if(gen!==clientGeneration||connection!==conn){stopClientHeartbeat();return;}
      if(Date.now()-lastActivityAt>12000){handleClientDrop(gen,conn,true);return;}
      try{conn.send({type:'ping',at:Date.now()});}catch(e){handleClientDrop(gen,conn,true);}
    },4000);
  }
  function rejectPending(error){
    for(const task of pending.values()){clearTimeout(task.timeout);task.reject(error);}
    pending.clear();
  }
  function handleClientDrop(gen,conn,forceClose=false){
    if(gen!==clientGeneration)return;
    if(droppedGeneration===gen){scheduleReconnect();return;}
    droppedGeneration=gen;
    stopClientHeartbeat();
    if(clientBrokerTimer){clearTimeout(clientBrokerTimer);clientBrokerTimer=null;}
    if(connection===conn)connection=null;
    rejectPending(Error('La conexión con la televisión se ha interrumpido. Reconectando automáticamente; vuelve a intentarlo en unos segundos.'));
    if(forceClose&&conn){try{conn.close();}catch(e){}}
    if(peer){const old=peer;peer=null;try{old.destroy();}catch(e){}}
    if(reconnectWanted){enterReconnecting();scheduleReconnect();}
  }
  function scheduleClientBrokerReconnect(gen,current){
    if(clientBrokerTimer||gen!==clientGeneration||peer!==current)return;
    clientBrokerAttempt++;
    clientBrokerTimer=setTimeout(()=>{
      clientBrokerTimer=null;
      if(gen!==clientGeneration||peer!==current||current.destroyed)return;
      if(current.disconnected){
        try{current.reconnect();}catch(e){}
        scheduleClientBrokerReconnect(gen,current);
      }
    },backoffDelay(clientBrokerAttempt));
  }

  function attemptConnect(){
    if(connection?.open)return Promise.resolve(connection);
    if(connecting)return connecting;
    const gen=++clientGeneration;
    droppedGeneration=-1;
    const promise=(async()=>{
      let options;
      try{options=await peerOptions();}
      catch(e){const error=e instanceof Error?e:Error(String(e));if(relayProblem)error.noRetry=true;throw error;}
      if(gen!==clientGeneration){const error=Error('Conexión sustituida por un intento más reciente.');error.noRetry=true;throw error;}
      return await new Promise((resolve,reject)=>{
        let done=false,peerOpened=false,currentPeer=null,currentConn=null;
        const timeout=setTimeout(()=>fail(Error('No se encuentra la sala todavía. Mantén la televisión abierta, comprueba el código y espera: seguiremos reintentando.')),15000);
        function fail(error){
          if(done)return;done=true;clearTimeout(timeout);stopClientHeartbeat();
          if(gen===clientGeneration){
            if(connection===currentConn)connection=null;
            if(peer===currentPeer){peer=null;try{currentPeer?.destroy();}catch(e){}}
          }
          reject(error);
        }
        function succeed(conn){
          if(done)return;done=true;clearTimeout(timeout);
          reconnectAttempt=0;clientBrokerAttempt=0;clearGrace();
          status('Conectado a la sala '+room);
          startClientHeartbeat(gen,conn);
          notifyConnectionWaiters(conn);
          resolve(conn);
        }
        try{currentPeer=new Peer(options);}catch(e){fail(readableConnectionError(e));return;}
        peer=currentPeer;
        currentPeer.on('open',()=>{
          if(gen!==clientGeneration||peer!==currentPeer)return;
          if(peerOpened){ /* broker reconnected; the data channel governs */
            clientBrokerAttempt=0;
            if(clientBrokerTimer){clearTimeout(clientBrokerTimer);clientBrokerTimer=null;}
            if(connection?.open)status('Conectado a la sala '+room);
            return;
          }
          peerOpened=true;
          let conn;
          try{conn=currentPeer.connect(PREFIX+room,{reliable:true,serialization:'binary'});}
          catch(e){fail(readableConnectionError(e));return;}
          currentConn=conn;connection=conn;
          conn.on('open',()=>{if(gen!==clientGeneration||connection!==conn)return;lastActivityAt=Date.now();succeed(conn);});
          conn.on('data',message=>{
            if(gen!==clientGeneration||connection!==conn)return;
            lastActivityAt=Date.now();
            if(message?.type==='ping'){try{conn.send({type:'pong',at:message.at});}catch(e){handleClientDrop(gen,conn,true);}return;}
            if(message?.type==='pong')return;
            if(message?.type==='reply'&&pending.has(message.id)){
              const task=pending.get(message.id);pending.delete(message.id);clearTimeout(task.timeout);task.resolve(message);
            }
          });
          conn.on('close',()=>{
            if(gen!==clientGeneration||connection!==conn)return;
            if(!done)fail(Error('La conexión con la televisión se cerró antes de completarse. Seguimos reintentando; mantén la televisión abierta.'));
            else handleClientDrop(gen,conn);
          });
          conn.on('error',error=>{
            if(gen!==clientGeneration||connection!==conn)return;
            if(!done)fail(readableConnectionError(error));
            else handleClientDrop(gen,conn,true);
          });
        });
        currentPeer.on('disconnected',()=>{
          if(gen!==clientGeneration||peer!==currentPeer)return;
          if(!done){fail(Error('Se perdió el contacto con el servicio de conexión. Seguimos reintentando; comprueba tu conexión a internet.'));return;}
          /* Signalling dropped but the data channel may still work:
             reconnect to the broker quietly, heartbeat decides the rest. */
          scheduleClientBrokerReconnect(gen,currentPeer);
        });
        currentPeer.on('close',()=>{
          if(gen!==clientGeneration||peer!==currentPeer)return;
          if(!done)fail(Error('La conexión se cerró antes de completarse. Seguimos reintentando; mantén la televisión abierta.'));
          else if(currentConn)handleClientDrop(gen,currentConn,true);
        });
        currentPeer.on('error',error=>{
          if(gen!==clientGeneration||peer!==currentPeer)return;
          const e=error?.type==='peer-unavailable'
            ?Error('La sala todavía no está abierta en la televisión. Mantén esa pestaña abierta; seguiremos reintentando.')
            :readableConnectionError(error);
          if(!done)fail(e);
          else if(error?.type==='network'||error?.type==='server-error'||error?.type==='socket-error'||error?.type==='socket-closed')scheduleClientBrokerReconnect(gen,currentPeer);
          else if(currentConn)handleClientDrop(gen,currentConn,true);
        });
      });
    })();
    connecting=promise;
    promise.then(
      ()=>{if(connecting===promise)connecting=null;},
      error=>{
        if(connecting===promise)connecting=null;
        if(gen!==clientGeneration)return;
        if(error?.noRetry){
          reconnectWanted=false;clearGrace();status(error.message);failConnectionWaiters(error);return;
        }
        if(reconnectWanted){enterReconnecting();scheduleReconnect();}
      }
    );
    return promise;
  }

  function validRoomCode(value){return /^[A-Z2-9]{6}$/.test(value);}
  function connect(requestedRoom){
    const candidate=String(requestedRoom||lastClientRoom||room||'').trim().toUpperCase();
    if(!validRoomCode(candidate))return Promise.reject(Error('Introduce las seis letras y números de la sala que muestra la televisión.'));
    try{ensurePeerLibrary();}catch(e){return Promise.reject(e);}
    mode='client';maybeWakeLock();
    if(connection?.open&&candidate===lastClientRoom)return Promise.resolve(connection);
    if(connecting&&candidate===lastClientRoom)return connecting;
    if(candidate!==lastClientRoom&&(connection||connecting||reconnectTimer)){
      /* Switching rooms: retire the old attempt so its events are ignored. */
      clientGeneration++;droppedGeneration=clientGeneration;
      stopClientHeartbeat();rejectPending(Error('Has cambiado de sala. Vuelve a intentarlo en la sala nueva.'));
      failConnectionWaiters(Error('Has cambiado de sala. Vuelve a intentarlo en la sala nueva.'));
      if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}
      connecting=null;connection=null;
      if(peer){const old=peer;peer=null;try{old.destroy();}catch(e){}}
      reconnectAttempt=0;clearGrace();
    }
    room=candidate;lastClientRoom=candidate;reconnectWanted=true;
    if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}
    if(!connection?.open)status('Conectando con la sala '+room+'…');
    return attemptConnect();
  }
  function reconnect(){
    if(mode==='hub'||hub){
      maybeWakeLock();
      if(hubPeerOpen&&peer&&!peer.disconnected){hub.display();return Promise.resolve(room);}
      if(peer&&!peer.destroyed&&peer.disconnected){
        status('🟠 Reconectando la sala…');
        try{peer.reconnect();}catch(e){}
        scheduleHubBrokerReconnect(hubGeneration,peer);
        return Promise.resolve(room);
      }
      if(hubStarting)return hubStarting;
      return startHub(room);
    }
    const candidate=String(lastClientRoom||new URLSearchParams(location.search).get('room')||room||'').trim().toUpperCase();
    if(!validRoomCode(candidate))return Promise.reject(Error('Introduce las seis letras y números de la sala que muestra la televisión.'));
    mode='client';maybeWakeLock();
    reconnectAttempt=0;clearGrace();
    if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}
    if(connecting&&candidate===lastClientRoom)return connecting;
    if(connection?.open&&candidate===lastClientRoom){
      if(Date.now()-lastActivityAt>12000){
        handleClientDrop(clientGeneration,connection,true);
        if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}
        return attemptConnect();
      }
      try{connection.send({type:'ping',at:Date.now()});}catch(e){handleClientDrop(clientGeneration,connection,true);if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}return attemptConnect();}
      return Promise.resolve(connection);
    }
    return connect(candidate);
  }

  /* ---- Hub (TV) ---- */
  function startHubHeartbeat(){
    if(hubHeartbeatTimer)return;
    hubHeartbeatTimer=setInterval(()=>{
      const now=Date.now();
      for(const [conn,info] of [...hubConnections]){
        if(now-info.last>12000){hubConnections.delete(conn);try{conn.close();}catch(e){}continue;}
        try{conn.send({type:'ping',at:now});}
        catch(e){hubConnections.delete(conn);try{conn.close();}catch(error){}}
      }
      if(!hubConnections.size){clearInterval(hubHeartbeatTimer);hubHeartbeatTimer=null;}
    },4000);
  }
  function registerHubConnection(gen,current,conn){
    hubConnections.set(conn,{last:Date.now()});
    startHubHeartbeat();
    conn.on('open',()=>{const info=hubConnections.get(conn);if(info)info.last=Date.now();});
    conn.on('data',message=>{
      const info=hubConnections.get(conn);if(info)info.last=Date.now();
      if(message?.type==='ping'){try{conn.send({type:'pong',at:message.at});}catch(e){}return;}
      if(message?.type==='pong')return;
      if(!message||message.type!=='rpc'||typeof message.id!=='string'||typeof message.path!=='string')return;
      if(JSON.stringify(message).length>1100000)return;
      const reply=hub.request(message.path,message.options||{},false,conn.connectionId);
      try{conn.send({type:'reply',id:message.id,...reply});}catch(e){}
    });
    const forget=()=>{hubConnections.delete(conn);};
    conn.on('close',forget);
    conn.on('error',forget);
  }
  function scheduleHubBrokerReconnect(gen,current){
    if(hubBrokerTimer||gen!==hubGeneration||peer!==current)return;
    hubBrokerAttempt++;
    hubBrokerTimer=setTimeout(()=>{
      hubBrokerTimer=null;
      if(gen!==hubGeneration||peer!==current||current.destroyed)return;
      if(current.disconnected){
        try{current.reconnect();}catch(e){}
        scheduleHubBrokerReconnect(gen,current);
      }
    },backoffDelay(hubBrokerAttempt));
  }
  function runHubPeer(options){
    return new Promise((resolve,reject)=>{
      const gen=++hubGeneration;
      const deadline=Date.now()+90000; /* keep recovering the id for >=90s */
      let ready=false,settled=false,attempt=0;
      function retryOrFail(error,current){
        if(peer===current)peer=null;
        try{current?.destroy();}catch(e){}
        hubPeerOpen=false;
        const retryable=!['browser-incompatible','invalid-id','invalid-key','ssl-unavailable'].includes(error?.type);
        if(retryable&&(ready||Date.now()<deadline)){
          status(error?.type==='unavailable-id'
            ?'🟠 Recuperando la sala… La sesión anterior puede tardar un poco en liberarse; mantén esta pestaña abierta.'
            :'🟠 Recuperando la sala… Mantén esta pestaña abierta; seguiremos reintentando.');
          if(hubRetryTimer)clearTimeout(hubRetryTimer);
          hubRetryTimer=setTimeout(()=>{hubRetryTimer=null;if(gen===hubGeneration)create();},backoffDelay(attempt,ready?15000:5000));
          return;
        }
        const message=error?.type==='unavailable-id'
          ?'No se pudo recuperar la sala porque otra sesión sigue ocupándola. Cierra cualquier otra pestaña de televisión con esta sala y vuelve a intentarlo, o crea una sala nueva.'
          :'No se pudo abrir la sala. Comprueba internet en la televisión y vuelve a intentarlo.';
        status(message);
        if(!settled){settled=true;reject(Error(message));}
      }
      function create(){
        attempt++;
        let current;
        try{current=new Peer(PREFIX+room,options);}
        catch(e){retryOrFail(e,null);return;}
        peer=current;hubPeerOpen=false;
        const attemptTimer=setTimeout(()=>{
          if(gen!==hubGeneration||peer!==current||hubPeerOpen)return;
          retryOrFail(Error('La sala no respondió a tiempo.'),current);
        },15000);
        current.on('open',()=>{
          if(gen!==hubGeneration||peer!==current)return;
          clearTimeout(attemptTimer);
          hubPeerOpen=true;hubBrokerAttempt=0;
          if(hubBrokerTimer){clearTimeout(hubBrokerTimer);hubBrokerTimer=null;}
          status('Sala '+room+' abierta');
          hub.display(); /* retake the saved snapshot on screen */
          maybeWakeLock();
          if(!settled){settled=true;ready=true;resolve(room);}
          ready=true;
        });
        current.on('connection',conn=>{if(gen===hubGeneration&&peer===current)registerHubConnection(gen,current,conn);});
        current.on('disconnected',()=>{
          if(gen!==hubGeneration||peer!==current)return;
          hubPeerOpen=false;
          status('🟠 Reconectando la sala…');
          scheduleHubBrokerReconnect(gen,current);
        });
        current.on('close',()=>{
          if(gen!==hubGeneration||peer!==current)return;
          clearTimeout(attemptTimer);
          if(ready)retryOrFail(Error('La sala se cerró.'),current);
        });
        current.on('error',error=>{
          if(gen!==hubGeneration||peer!==current)return;
          if(!ready){clearTimeout(attemptTimer);retryOrFail(error,current);return;}
          if(error?.type==='peer-unavailable')return;
          if(['network','server-error','socket-error','socket-closed'].includes(error?.type)){
            hubPeerOpen=false;status('🟠 Reconectando la sala…');scheduleHubBrokerReconnect(gen,current);return;
          }
          status('La sala ha tenido un problema de conexión. Seguimos reintentando; mantén esta pestaña abierta.');
        });
      }
      create();
    });
  }
  async function startHub(requestedRoom){
    const candidate=String(requestedRoom||'').trim().toUpperCase();
    if(hub&&(hubPeerOpen||hubStarting||hubRetryTimer||peer)){
      /* Already open or recovering: keep the same room and snapshot. */
      mode='hub';maybeWakeLock();hub.display();
      return hubStarting||Promise.resolve(room);
    }
    ensurePeerLibrary();
    mode='hub';
    const nextRoom=candidate||(hub?room:code());
    let recovering=Boolean(hub);
    if(!hub||nextRoom!==room){
      room=nextRoom;
      let saved={};try{saved=JSON.parse(localStorage.getItem('borderland-online-hub-'+room))||{};}catch(e){}
      recovering=Object.keys(saved).length>0;
      hub=makeHub(saved); /* retakes the state saved in localStorage */
    }else{
      room=nextRoom;
    }
    try{const u=new URL(location.href);u.searchParams.set('room',room);history.replaceState(null,'',u.href);}catch(e){}
    maybeWakeLock();
    status(recovering?'🟠 Recuperando la sala…':'Abriendo la sala…');
    const starting=(async()=>{
      const options=await peerOptions();
      return runHubPeer(options);
    })();
    hubStarting=starting;
    starting.then(
      ()=>{if(hubStarting===starting)hubStarting=null;},
      ()=>{if(hubStarting===starting)hubStarting=null;}
    );
    return starting;
  }

  async function request(path,options={}){
    if(hub)return hub.request(path,options,true);
    const candidate=String(new URLSearchParams(location.search).get('room')||lastClientRoom||room||'').trim().toUpperCase();
    if(!validRoomCode(candidate))throw Error('Introduce las seis letras y números de la sala que muestra la televisión.');
    if(candidate!==lastClientRoom||(!connection?.open&&!connecting&&!reconnectTimer)){
      connect(candidate).catch(()=>{}); /* background reconnection keeps going */
    }
    const conn=await waitForConnection(20000);
    const gen=clientGeneration;
    const id=String(++nextRequest)+'-'+Date.now();
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{
        pending.delete(id);
        reject(Error('La televisión no responde. Reconectando automáticamente; comprueba que sigue abierta y vuelve a intentarlo.'));
        if(connection===conn)handleClientDrop(gen,conn,true);
      },12000);
      pending.set(id,{resolve,reject,timeout});
      try{conn.send({type:'rpc',id,path,options:{method:options.method||'GET',headers:options.headers||{},body:options.body}});}
      catch(e){
        pending.delete(id);clearTimeout(timeout);
        reject(Error('No se pudo enviar la petición. Reconectando automáticamente; vuelve a intentarlo en unos segundos.'));
        if(connection===conn)handleClientDrop(gen,conn,true);
      }
    });
  }

  function onForeground(){
    maybeWakeLock();
    if(mode==='hub'){
      if(peer&&!peer.destroyed&&peer.disconnected){
        try{peer.reconnect();}catch(e){}
        scheduleHubBrokerReconnect(hubGeneration,peer);
      }
      return;
    }
    if(!reconnectWanted)return;
    if(connection?.open){
      if(Date.now()-lastActivityAt>12000)reconnect().catch(()=>{});
      else{try{connection.send({type:'ping',at:Date.now()});}catch(e){reconnect().catch(()=>{});}}
      return;
    }
    if(!connecting){
      if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}
      attemptConnect().catch(()=>{});
    }
  }
  try{
    if(typeof document!=='undefined'&&document.addEventListener)
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')onForeground();});
    if(typeof window!=='undefined'&&window.addEventListener)
      window.addEventListener('online',onForeground);
  }catch(e){}

  window.BorderlandOnline={startHub,connect,reconnect,request,pageURL,validateRelayEndpoint,validateIceServers,testRelayEndpoint,relayReloadURL,get relayConfigured(){return Boolean(relayEndpoint);},get room(){return room;},get connectionState(){return connectionState();},onDisplay(fn){listeners.add(fn);return()=>listeners.delete(fn);},qr(element,text,size=200){if(typeof QRCode==='undefined'){element.textContent='QR no disponible. Usa el enlace.';return;}element.textContent='';new QRCode(element,{text,width:size,height:size,colorDark:'#101114',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});}};
})();
