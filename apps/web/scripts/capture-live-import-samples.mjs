import {JSDOM} from "jsdom";
import {writeFile} from "node:fs/promises";
// Uso: node scripts/capture-live-import-samples.mjs [anfa] [cbf] [espn] [espn-divisions] [espn-serie-a] [primera-b] [primera-b-decider]
// Sin argumentos captura todas las muestras; con argumentos, sólo las fuentes indicadas.
const base="src/test-utils/fixtures/live/";
const only=new Set(process.argv.slice(2));
const known=new Set(["anfa","cbf","espn","espn-divisions","espn-serie-a","primera-b","primera-b-decider"]);
for(const name of only)if(!known.has(name))throw new Error(`Fuente desconocida: ${name}`);
const want=name=>only.size===0||only.has(name);
function arrayAfter(body,index){const marker=body.lastIndexOf('"data":',index);const start=body.indexOf("[",marker);let depth=0,string=false,escaped=false;
 for(let i=start;i<body.length;i++){const c=body[i];if(string){if(escaped)escaped=false;else if(c==="\\")escaped=true;else if(c==='"')string=false;}else if(c==='"')string=true;else if(c==="[")depth++;else if(c==="]"&&--depth===0)return JSON.parse(body.slice(start,i+1));}throw new Error("Lista CBF incompleta");}

if(want("anfa")){
const anfaUrl="https://anfaterceradivision.cl/assets/php/calendario_ta.php?j=26";
const anfaResponse=await fetch(anfaUrl,{signal:AbortSignal.timeout(25000)});
if(!anfaResponse.ok)throw new Error(`ANFA HTTP ${anfaResponse.status}`);
const dom=new JSDOM(await anfaResponse.text());
const row=[...dom.window.document.querySelectorAll("tr")].find(row=>/Futuro/.test(row.textContent)&&/Oriente/.test(row.textContent));
if(!row)throw new Error("No se encontró la muestra ANFA");
const cells=[...row.querySelectorAll(":scope > td")];
const sample={sourceUrl:anfaUrl,capturedAt:new Date().toISOString(),round:Number(cells[0].textContent.trim()),
 home:cells[1].querySelector(".team-cell strong").textContent.trim(),score:cells[2].querySelector(".resultado-box").textContent.trim(),away:cells[3].querySelector(".team-cell strong").textContent.trim()};
await writeFile(base+"anfa-pending.json",JSON.stringify(sample,null,2)+"\n");dom.window.close();
const repeated=[];
for(const round of [10,23]){
 const url=`https://anfaterceradivision.cl/assets/php/calendario_ta.php?j=${round}`;
 const response=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw new Error(`ANFA HTTP ${response.status}`);
 const page=new JSDOM(await response.text());
 const row=[...page.window.document.querySelectorAll("table.table-striped.table-responsive.table-hover")][0];
 const match=[...row.querySelectorAll("tbody tr")].find(row=>/Cabrero/.test(row.textContent)&&/Agu/.test(row.textContent));
 if(!match)throw new Error("No se encontró la localía repetida");
 const cells=[...match.querySelectorAll(":scope > td")];
 repeated.push({sourceUrl:url,round,home:cells[1].querySelector(".team-cell strong").textContent.trim(),score:cells[2].querySelector(".resultado-box").textContent.trim(),away:cells[3].querySelector(".team-cell strong").textContent.trim()});page.window.close();
}
await writeFile(base+"anfa-repeated-home.json",JSON.stringify({capturedAt:new Date().toISOString(),matches:repeated},null,2)+"\n");
console.log(JSON.stringify({anfa:sample,repeated}));
}

if(want("cbf")){
const samples=[];
for(const id of ["1996","1997"]){const url=`https://www.cbf.com.br/futebol-brasileiro/tabelas/copa-do-brasil/masculino/2026/${id}`;
 const response=await fetch(url,{headers:{RSC:"1"},signal:AbortSignal.timeout(25000)});if(!response.ok)throw new Error(`CBF HTTP ${response.status}`);
 const body=await response.text();const records=arrayAfter(body,body.indexOf('"id_jogo"'));
 const cleanTeam=team=>({id:team.id,nome:team.nome,gols:team.gols,panaltis:team.panaltis});
 const matches=records.filter(m=>m.mandante?.nome?.startsWith("Oper")||m.visitante?.nome?.startsWith("Oper"))
  .map(m=>({id_jogo:m.id_jogo,rodada:m.rodada,mandante:cleanTeam(m.mandante),visitante:cleanTeam(m.visitante)}));
 samples.push({sourceUrl:url,phaseId:id,matches});
}
await writeFile(base+"cbf-homonyms.json",JSON.stringify({capturedAt:new Date().toISOString(),samples},null,2)+"\n");
const aggregateUrl="https://www.cbf.com.br/futebol-brasileiro/tabelas/copa-do-brasil/masculino/2026/1999";
const aggregateResponse=await fetch(aggregateUrl,{headers:{RSC:"1"},signal:AbortSignal.timeout(25000)});
if(!aggregateResponse.ok)throw new Error(`CBF HTTP ${aggregateResponse.status}`);
const aggregateBody=await aggregateResponse.text();const aggregateGames=arrayAfter(aggregateBody,aggregateBody.indexOf('"id_jogo"'));
const second=aggregateGames.find(m=>Number(m.rodada)===2&&Number(m.mandante.gols)!==Number(m.visitante.gols)&&(Number(m.mandante.panaltis)>0||Number(m.visitante.panaltis)>0));
if(!second)throw new Error("No se encontró una vuelta con penales por global");
const first=aggregateGames.find(m=>Number(m.rodada)===1&&m.mandante.id===second.visitante.id&&m.visitante.id===second.mandante.id);
const cleanMatch=m=>({id_jogo:m.id_jogo,rodada:m.rodada,mandante:{id:m.mandante.id,nome:m.mandante.nome,gols:m.mandante.gols,panaltis:m.mandante.panaltis},visitante:{id:m.visitante.id,nome:m.visitante.nome,gols:m.visitante.gols,panaltis:m.visitante.panaltis}});
await writeFile(base+"cbf-aggregate-penalties.json",JSON.stringify({sourceUrl:aggregateUrl,capturedAt:new Date().toISOString(),matches:[first,second].map(cleanMatch)},null,2)+"\n");
console.log(JSON.stringify({cbf:samples,aggregate:[first,second].map(cleanMatch)}));
}

if(want("espn")){
const espnUrl="https://site.api.espn.com/apis/site/v2/sports/soccer/conmebol.sudamericana/scoreboard?dates=2026&limit=1000";
const espnResponse=await fetch(espnUrl,{signal:AbortSignal.timeout(25000)});if(!espnResponse.ok)throw new Error(`ESPN HTTP ${espnResponse.status}`);
const scoreboard=await espnResponse.json();
const selected=[scoreboard.events.find(e=>e.season?.slug==="group-stage"),scoreboard.events.find(e=>e.competitions?.[0]?.status?.type?.state==="pre")].filter(Boolean);
const events=selected.map(e=>({id:e.id,date:e.date,season:e.season,competitions:e.competitions.slice(0,1).map(c=>({status:c.status,...(c.leg?{leg:c.leg}:{}),...(c.group?{group:c.group}:{}),competitors:c.competitors.map(t=>({homeAway:t.homeAway,team:{id:t.team.id,displayName:t.team.displayName},...(t.score!==undefined?{score:t.score}:{}),...(t.shootoutScore!==undefined?{shootoutScore:t.shootoutScore}:{})}))}))}));
await writeFile(base+"espn-continental-schedule.json",JSON.stringify({sourceUrl:espnUrl,capturedAt:new Date().toISOString(),events},null,2)+"\n");
console.log(JSON.stringify({continentalEvents:events.length}));
}

// Temporadas de ESPN reducidas a fecha, fase, ida/vuelta, estado, clubes, marcador y, sólo con prórroga o penales, los goles con su minuto.
const espnApi="https://site.api.espn.com/apis/site/v2/sports/soccer/";
const getEspnJson=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw new Error(`ESPN HTTP ${r.status} ${url}`);return r.json();};
const espnGoal=d=>({scoringPlay:d.scoringPlay,scoreValue:d.scoreValue,...(d.shootout?{shootout:true}:{}),team:{id:d.team?.id},clock:{displayValue:d.clock?.displayValue}});
const slimEspnEvent=e=>{const c=e.competitions[0];const extended=/FINAL_AET|FINAL_PEN/i.test(c.status?.type?.name??"");
 return {id:e.id,date:e.date,season:{year:e.season?.year,slug:e.season?.slug},competitions:[{status:{type:{name:c.status?.type?.name,state:c.status?.type?.state,completed:c.status?.type?.completed}},
 ...(c.leg?{leg:{value:c.leg.value}}:{}),...(extended&&Array.isArray(c.details)?{details:c.details.filter(d=>d.scoringPlay).map(espnGoal)}:{}),
 competitors:c.competitors.map(t=>({homeAway:t.homeAway,team:{id:t.team.id,displayName:t.team.displayName},...(t.score!==undefined?{score:t.score}:{})}))}]};};

if(want("espn-divisions")){
// Temporada completa de Primera Nacional y Série B: los cruces de ascenso sólo se comprueban contra la tabla entera.
const api=espnApi,getJson=getEspnJson,slim=slimEspnEvent;
for(const [slug,file,phases] of [["arg.2","espn-primera-nacional-2026.json",["championship-final","torneo-reducido---first-round","torneo-reducido---quarterfinals","torneo-reducido---semifinals"]],
 ["bra.2","espn-serie-b-2026.json",["promotion-playoffs"]]]){
 const sourceUrl=`${api}${slug}/scoreboard?dates=2026&limit=1000`;const scoreboard=await getJson(sourceUrl);
 const published=new Set(scoreboard.events.map(e=>e.season?.slug));
 for(const phase of phases)if(!published.has(phase))throw new Error(`ESPN ya no publica la fase ${phase} en ${slug}.`);
 const sample={sourceUrl,capturedAt:new Date().toISOString(),events:scoreboard.events.map(slim)};
 if(slug==="arg.2"){const standingsUrl=`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings?season=2026`;const table=await getJson(standingsUrl);
  sample.standingsUrl=standingsUrl;sample.standings={children:table.children.map(g=>({name:g.name,standings:{season:g.standings.season,entries:g.standings.entries.map(x=>({team:{displayName:x.team.displayName}}))}}))};}
 await writeFile(base+file,JSON.stringify(sample)+"\n");
 console.log(JSON.stringify({file,events:sample.events.length,phases:[...published]}));
}
}

if(want("espn-serie-a")){
// Série A 2026 completa (bra.1): 380 partidos de una sola fase. Sin tarjetas: ESPN no acredita la cobertura de eventos.
const sourceUrl=`${espnApi}bra.1/scoreboard?dates=2026&limit=1000`;const scoreboard=await getEspnJson(sourceUrl);
const finished=scoreboard.events.filter(e=>e.competitions[0]?.status?.type?.completed);
if(finished.length<380)throw new Error(`ESPN publica ${finished.length} partidos terminados de la Série A 2026; se esperaban 380.`);
const sample={sourceUrl,capturedAt:new Date().toISOString(),events:scoreboard.events.map(slimEspnEvent)};
await writeFile(base+"espn-serie-a-2026.json",JSON.stringify(sample)+"\n");
console.log(JSON.stringify({file:"espn-serie-a-2026.json",events:sample.events.length,finished:finished.length}));
}

if(want("primera-b")){
// Campeonato de Ascenso 2026 (campeonatochileno.cl): Liguilla, rondas posteriores y fase regular,
// reducidas a identificador, clubes, fecha/hora, estado, marcador y penales publicados.
const sourceUrl="https://www.campeonatochileno.cl/competition/campeonato-de-ascenso-caixun-2026/";
const response=await fetch(sourceUrl,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw new Error(`Campeonato Chileno HTTP ${response.status}`);
const page=new JSDOM(await response.text());const document=page.window.document;
const text=(element,selector)=>element.querySelector(selector)?.textContent?.trim()??"";
const game=element=>{const special=text(element,".match-slim__bottom-special");return {id:element.getAttribute("data-anwp-match"),home:text(element,".match-slim__team-home-title"),away:text(element,".match-slim__team-away-title"),
 datetime:element.getAttribute("data-fl-game-datetime"),status:element.classList.contains("game-status-1")?1:0,homeGoals:text(element,".anwp-fl-game__scores-home"),awayGoals:text(element,".anwp-fl-game__scores-away"),...(special?{special}:{})};};
const headings=[...document.querySelectorAll(".competition__stage-title")];
const liguillaHeading=headings.find(h=>h.textContent.trim()==="Liguilla Ascenso");
const fixtureHeading=headings.find(h=>h.textContent.trim()==="Fixture");
if(!liguillaHeading||!fixtureHeading)throw new Error("No se encontraron las etapas Liguilla Ascenso y Fixture");
const ties=[];const laterRounds=[];
for(let sibling=liguillaHeading.closest(".anwp-section").nextElementSibling;sibling&&!sibling.querySelector(".competition__stage-title");sibling=sibling.nextElementSibling){
 const roundTitle=sibling.matches(".competition__group-wrapper")?undefined:text(sibling,".competition__round-title");
 if(roundTitle){laterRounds.push({title:roundTitle,ties:[],emptyWrappers:0});continue;}
 if(!sibling.matches(".competition__group-wrapper"))continue;
 const games=[...sibling.querySelectorAll(":scope > .anwp-fl-game")].map(game);
 const round=laterRounds.at(-1);
 if(!round)ties.push(games);else if(games.length===0)round.emptyWrappers++;else round.ties.push(games);
}
if(ties.length===0)throw new Error("No se encontraron las llaves de la Liguilla Ascenso");
const fixtureGroup=fixtureHeading.closest(".anwp-section").nextElementSibling;
const looseGames=[];const regularSeason=[];
for(const child of fixtureGroup.children){
 const title=text(child,".competition__round-title");
 if(title){regularSeason.push({title,matches:[]});continue;}
 if(!child.matches(".anwp-fl-game"))continue;
 (regularSeason.at(-1)?.matches??looseGames).push(game(child));
}
const deciderHeadings=headings.map(h=>h.textContent.trim()).filter(t=>/definici[oó]n/i.test(t));
const sample={capturedAt:new Date().toISOString(),sourceUrl,stage:"Liguilla Ascenso",ties,laterRounds,looseGames,
 titleDeciderPublished:deciderHeadings.length>0,regularSeason};
await writeFile(base+"primera-b-liguilla-2026.json",JSON.stringify(sample,null,2)+"\n");page.window.close();
console.log(JSON.stringify({ties:ties.length,laterRounds:laterRounds.map(r=>({title:r.title,ties:r.ties.length,emptyWrappers:r.emptyWrappers})),looseGames:looseGames.length,
 titleDeciderPublished:sample.titleDeciderPublished,regularRounds:regularSeason.length,regularMatches:regularSeason.reduce((n,r)=>n+r.matches.length,0)}));
}

if(want("primera-b-decider")){
// Nota oficial que documenta la Definición del título 2026, ausente del fixture publicado.
// Se guardan título, fecha de publicación y los datos del partido leídos de la nota (no su texto).
// Si la nota no permite leer alguno de ellos, la captura falla en vez de guardar datos incompletos.
const noteUrl="https://www.campeonatochileno.cl/?p=63194";
const response=await fetch(noteUrl,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw new Error(`Campeonato Chileno HTTP ${response.status}`);
const page=new JSDOM(await response.text());const document=page.window.document;
const title=(document.querySelector("h1")?.textContent??document.title).trim();
const published=document.querySelector('meta[property="article:published_time"]')?.getAttribute("content")
 ??document.querySelector("time[datetime]")?.getAttribute("datetime")??null;
for(const node of document.querySelectorAll("style,script,noscript"))node.remove();
const body=(document.querySelector("article")??document.body).textContent.replace(/\s+/g," ");
const read=(pattern,what)=>{const found=pattern.exec(body);if(!found)throw new Error(`La nota no permite leer ${what}.`);return found;};
// Orden de la definición: el 1.º de la fase regular (Cobreloa) figura como local.
const [home,away]=["Cobreloa","San Luis"];
for(const team of [home,away])if(!body.includes(team))throw new Error(`La nota no menciona a ${team}.`);
const months=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const [,day,month]=read(/disputada[^.]*?\b(\d{1,2}) de ([a-záéíóú]+)/i,"la fecha del partido");
const monthNumber=months.indexOf(month.toLowerCase())+1;
if(!monthNumber||!published)throw new Error("La nota no permite fechar el partido.");
const date=`${published.slice(0,4)}-${String(monthNumber).padStart(2,"0")}-${day.padStart(2,"0")}`;
const venue=read(/en el (Estadio [^,.]+)/,"el estadio")[1].trim();
const score=read(/igualaron (\d+)-(\d+)/,"el marcador").slice(1,3).map(Number);
const penalties=read(/(\d+)-(\d+) mediante lanzamientos penales/,"los penales").slice(1,3).map(Number);
const extraTime=/pr[oó]rroga|alargue|tiempo suplementario/i.test(body);
const sample={capturedAt:new Date().toISOString(),sourceUrl:noteUrl,finalUrl:response.url,status:response.status,title,published,
 match:{date,venue,home,away,score,penalties,extraTime}};
await writeFile(base+"primera-b-title-decider-2026.json",JSON.stringify(sample,null,2)+"\n");page.window.close();
console.log(JSON.stringify(sample,null,2));
}
