import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const launchParams=new URLSearchParams(location.search);if(launchParams.get("entry")!=="1"){location.replace("../");}else{launchParams.delete("entry");history.replaceState(null,"",location.pathname+(launchParams.toString()?"?"+launchParams.toString():""));}
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";
import { Brush, Evaluator, ADDITION, SUBTRACTION } from "https://cdn.jsdelivr.net/npm/three-bvh-csg@0.0.18/+esm";
import JSZip from "https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm";
import { mergeVertices } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/BufferGeometryUtils.js";
const $=id=>document.getElementById(id);
const fmtNum=value=>{const n=Number(value);return Number.isFinite(n)?String(Number(n.toFixed(2))):"—";};
const FINLAB_PREFS_KEY="finlab-user-settings-v1";
const userPrefs=(()=>{try{return {...{unit:"mm",decimals:2,imageVisible:true,imageOpacity:45,axes:true,snap:false,showAnchors:false,outlineEditMode:"parameter",autosave:true,saveInterval:0},...JSON.parse(localStorage.getItem(FINLAB_PREFS_KEY)||"{}")};}catch{return {unit:"mm",decimals:2,imageVisible:true,imageOpacity:45,axes:true,snap:false,showAnchors:false,outlineEditMode:"parameter",autosave:true,saveInterval:0};}})();
const unitFactor=()=>userPrefs.unit==="in"?1/25.4:userPrefs.unit==="cm"?.1:1;
const unitLabel=()=>userPrefs.unit==="in"?"in":userPrefs.unit==="cm"?"cm":"mm";
const fmtLength=value=>{const n=Number(value)*unitFactor();return Number.isFinite(n)?String(Number(n.toFixed(Number(userPrefs.decimals)||0))):"—";};
const parseLength=value=>{const n=Number(value);return Number.isFinite(n)?n/(unitFactor()):NaN;};
const savePrefs=()=>{try{localStorage.setItem(FINLAB_PREFS_KEY,JSON.stringify(userPrefs));}catch(e){console.warn("FINLAB Einstellungen konnten nicht gespeichert werden",e);}};
const snapEditorPoint=p=>userPrefs.snap?p.map(v=>Math.round(v/5)*5):p;
const presets={center:{height:120,base:110,tip:42,sweep:30,thickness:8,foilPos:38,cant:0,concavity:0},side:{height:125,base:112,tip:48,sweep:34,thickness:9,foilPos:40,cant:0,concavity:0}};
const keelBevelDefaults={cut:52.1659,height:12};
let importedOutline=null,importedAspect=1,outlinePoints=null,selectedPoint=null,dragPoint=null,sourceTipWidth=0,outlineAddPointArmed=false,outlineLastInsertAt=0;
let outlineFixedViewTransform=null;
let referenceImage=null,referenceCalibration=null,referenceOrientation=[1,0,0,1,0,0],referenceVisible=true,referenceOpacity=.45,referencePickMode=false,referencePickPoints=[];
let quadFin="front",quadRatio=.75,quadMode="proportional",quadBoxBase=null,quadRatioFrame=0;
let quadBoxes={front:"futures",rear:"futures-half"};let quadBoxPositions={front:{basePosition:35,baseLateral:0},rear:{basePosition:35,baseLateral:0}};
const params=new URLSearchParams(location.search);const initialFin=params.get("fin")==="center"?"center":"side";const allowedSetups=["thruster","single","twin","quad","sidebites"];const initialSetup=allowedSetups.includes(params.get("setup"))?params.get("setup"):"thruster";const systemParam=params.get("system");const initialBox=systemParam==="futures-half"?"futures-half":systemParam==="us-box"||systemParam==="usbox"?"usbox":systemParam==="fcs1"?"fcs1":"futures";const templateAliases={keel:"fin25",hpsb:"fin37",upright:"fin37"};const requestedTemplate=params.get("template");const initialTemplate=templateAliases[requestedTemplate]||(["fin37","fin25","fin7","fin15","fin21","fin20","custom"].includes(requestedTemplate)?requestedTemplate:(initialSetup==="single"?"fin7":initialSetup==="twin"?"fin25":"fin37"));
let state={finType:initialFin,template:initialTemplate,foilType:initialFin==="center"?"symmetric":"flat",setup:initialSetup,box:initialBox,...presets[initialFin],keelBevelCut:keelBevelDefaults.cut,keelBevelHeight:keelBevelDefaults.height};
const DESIGN_STORAGE_KEY="finlab-design-v2";
function cloneData(value){return value==null?value:JSON.parse(JSON.stringify(value));}
function designKey(setup=state.setup,finType=state.finType){return setup==="quad"?"quad:"+quadFin:setup==="sidebites"?"sidebites:"+state.template:setup==="single"?"single:"+finType+":"+state.template:setup+":"+finType;}
function historyKey(setup=state.setup,finType=state.finType){return setup==="single"?"single:"+finType+":"+state.template:setup==="sidebites"?"sidebites:"+state.template:designKey(setup,finType);}
function quadScaleSnapshot(s,scale){const q=cloneData(s);for(const k of ["height","base","tip","sweep","thickness","concavity"])if(Number.isFinite(q.state[k]))q.state[k]*=scale;if(q.outlinePoints){const p=q.outlinePoints;if(p.segments)p.segments.forEach(seg=>seg.forEach(v=>{v[0]*=scale;v[1]*=scale;}));for(const edge of ["lead","trail"])p[edge]?.forEach(v=>{v[0]*=scale;v[1]*=scale;if(Number.isFinite(v.m))v.m/=scale;});for(const k of ["height","base","tip","sweep"])if(Number.isFinite(p[k]))p[k]*=scale;}if(q.frontSpline)q.frontSpline.forEach(seg=>seg.forEach(v=>{v[0]*=scale;v[1]*=scale;}));return q;}
function applyQuadSnapshot(q){state={...state,...cloneData(q.state),setup:"quad",finType:"side",template:"fin37",foilType:"flat"};outlinePoints=cloneData(q.outlinePoints);foilSpline=cloneData(q.foilSpline)||foilSpline;frontSpline=cloneData(q.frontSpline)??null;importedOutline=cloneData(q.importedOutline)||null;importedAspect=Number(q.importedAspect)||1;}
function markQuadRearEdited(){if(state.setup==="quad"&&quadFin==="rear"&&quadMode==="proportional"){quadMode="individual";syncQuadControls();}}
function applyActiveQuadBoxPosition(){if(state.setup!=="quad")return;const p=quadBoxPositions[quadFin]||{basePosition:35,baseLateral:0};state.basePosition=Number.isFinite(Number(p.basePosition))?Number(p.basePosition):35;state.baseLateral=Number.isFinite(Number(p.baseLateral))?Number(p.baseLateral):0;}
function rememberActiveQuadBoxPosition(){if(state.setup==="quad")quadBoxPositions[quadFin]={basePosition:Number(state.basePosition??35),baseLateral:Number(state.baseLateral??0)};}
function deriveQuadRear(){const all=JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)||"{}"),front=all["quad:front"];if(!front)return false;quadBoxBase=Number(front.state.base)||null;applyQuadSnapshot(quadScaleSnapshot(front,quadRatio));applyActiveQuadBoxPosition();return true;}
function syncQuadControls(){if($("quad-fin-controls"))$("quad-fin-controls").hidden=state.setup!=="quad";if($("quad-rear-scale-control"))$("quad-rear-scale-control").hidden=state.setup!=="quad"||quadFin!=="rear";if($("quad-fin-role"))$("quad-fin-role").value=quadFin;if($("quad-ratio"))$("quad-ratio").value=fmtNum(quadRatio*100);if($("quad-ratio-value"))$("quad-ratio-value").value=fmtNum(quadRatio*100);if($("quad-ratio-out"))$("quad-ratio-out").textContent=fmtNum(quadRatio*100)+" %";if($("quad-mode"))$("quad-mode").textContent=quadMode==="proportional"?"Proportional von Front abgeleitet":"Individuell bearbeitet";if($("quad-reset-rear"))$("quad-reset-rear").hidden=state.setup!=="quad"||quadFin!=="rear";for(const role of ["front","rear"]){const el=$("quad-"+role+"-visibility");if(!el)continue;el.innerHTML=role===quadFin?'<span class="quad-visible-badge" style="display:inline-block;padding:5px 10px;border-radius:6px;background:#dcefe1;color:#246b3b;font-size:.82em;font-weight:600">Aktuell sichtbar</span>':'<button type="button" class="quad-show-button" data-quad-show="' +role+ '" style="padding:5px 12px;border:1px solid #b9b2a5;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:.82em;cursor:pointer">Anzeigen</button>';}}
function affineMultiply(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];}
function affineInverse(m){const det=m[0]*m[3]-m[1]*m[2];if(Math.abs(det)<1e-10)throw new Error("Bildausrichtung ist nicht invertierbar.");return [m[3]/det,-m[1]/det,-m[2]/det,m[0]/det,(m[2]*m[5]-m[3]*m[4])/det,(m[1]*m[4]-m[0]*m[5])/det];}
function orientReferenceImage(action){
 if(!referenceImage)return;
 const ops={rotateLeft:[0,-1,1,0,-20,340],rotateRight:[0,1,-1,0,340,20],flipHorizontal:[-1,0,0,1,320,0],flipVertical:[1,0,0,-1,0,360]};
 const op=ops[action];if(!op)return;
 referenceOrientation=affineMultiply(op,referenceOrientation);
 referenceCalibration=null;referencePickMode=false;referencePickPoints=[];
 $("reference-status").textContent="Bildausrichtung geändert. Bitte anschließend erneut kalibrieren.";$("reference-modal-status").textContent="Ausrichtung geändert. Die bisherige Kalibrierung wurde zurückgesetzt. Bitte Messpunkte neu setzen.";
 renderReferenceImage();saveDesign();
}

const FINLAB_HISTORY_KEY="FINLAB_HISTORY_V1";
const historyPending=Object.create(null),historyTimers=Object.create(null);
function readFinlabHistory(){try{return JSON.parse(localStorage.getItem(FINLAB_HISTORY_KEY)||"{}");}catch{return {};}}
function commitPendingHistory(key){
 if(historyTimers[key])clearTimeout(historyTimers[key]);
 delete historyTimers[key];
 const previous=historyPending[key];delete historyPending[key];
 if(!previous)return;
 const h=readFinlabHistory(),entry=h[key]||{undo:[],redo:[]};
 entry.undo.push(previous);if(entry.undo.length>20)entry.undo.shift();entry.redo=[];
 h[key]=entry;try{localStorage.setItem(FINLAB_HISTORY_KEY,JSON.stringify(h));}catch(err){console.warn("FINLAB Verlauf konnte nicht gespeichert werden",err);}refreshHistoryButtons();
}
function queueFinlabHistory(key,previous,next){
 if(!previous||JSON.stringify(previous)===JSON.stringify(next))return;
 if(!historyPending[key])historyPending[key]=cloneData(previous);
 if(historyTimers[key])clearTimeout(historyTimers[key]);
 historyTimers[key]=setTimeout(()=>commitPendingHistory(key),500);refreshHistoryButtons();
}
function moveFinlabHistory(direction){
 const key=historyKey(),storageKey=designKey();commitPendingHistory(key);
 const all=JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)||"{}"),current=all[storageKey];
 const h=readFinlabHistory(),entry=h[key]||{undo:[],redo:[]};
 const from=direction==="undo"?entry.undo:entry.redo,to=direction==="undo"?entry.redo:entry.undo;
 if(!from.length)return false;
 if(current)to.push(cloneData(current));
 const target=from.pop();all[storageKey]=cloneData(target);if(target.state?.setup==="quad"){all._quad={ratio:Number.isFinite(target.quadRatio)?target.quadRatio:quadRatio,mode:target.quadMode||quadMode,boxes:cloneData(target.quadBoxes)||cloneData(quadBoxes)};}
 try{localStorage.setItem(DESIGN_STORAGE_KEY,JSON.stringify(all));localStorage.setItem(FINLAB_HISTORY_KEY,JSON.stringify(h));}
 catch(err){console.warn("FINLAB Verlauf konnte nicht wiederhergestellt werden",err);return false;}
 // Restore snapshots directly: restoreDesign() may run template migrations
 // and replace valid edited Singlefin/Keel geometry with a starter outline.
 state={...state,...cloneData(target.state)};
 outlinePoints=cloneData(target.outlinePoints)??null;
 foilSpline=cloneData(target.foilSpline)||foilSpline;
 frontSpline=cloneData(target.frontSpline)??null;
 importedOutline=cloneData(target.importedOutline)||null;
 importedAspect=Number(target.importedAspect)||1;
 referenceImage=target.referenceImage||null;
 referenceCalibration=target.referenceCalibration||null;
 referenceOrientation=Array.isArray(target.referenceOrientation)&&target.referenceOrientation.length===6?target.referenceOrientation:[1,0,0,1,0,0];
 referenceVisible=target.referenceVisible!==false;
 referenceOpacity=Number.isFinite(target.referenceOpacity)?target.referenceOpacity:.45;
 if(target.state.setup==="quad"){
  quadFin=target.quadFin||"front";
  if(target.quadBoxes)quadBoxes=cloneData(target.quadBoxes);
  if(target.quadBoxPositions)quadBoxPositions=cloneData(target.quadBoxPositions);
  if(Number.isFinite(target.quadRatio))quadRatio=target.quadRatio;
  if(target.quadMode)quadMode=target.quadMode;
  quadBoxBase=Number.isFinite(target.quadBoxBase)?target.quadBoxBase:null;
 }
 syncReferenceImage();restoreControlsFromState();enforceSetupRules();renderExportFinList();update({skipSave:true,historyRestore:true});refreshHistoryButtons();
 return true;
}
function refreshHistoryButtons(){
 const key=historyKey(),entry=readFinlabHistory()[key]||{undo:[],redo:[]};
 const undo=$("toolbar-undo"),redo=$("toolbar-redo");
 if(undo){undo.disabled=!(entry.undo.length||historyPending[key]);undo.setAttribute("aria-disabled",String(undo.disabled));}
 if(redo){redo.disabled=!entry.redo.length;redo.setAttribute("aria-disabled",String(redo.disabled));}
}
window.finlabUndo=()=>moveFinlabHistory("undo");
window.finlabRedo=()=>moveFinlabHistory("redo");
// The page shell owns the toolbar click listeners and calls these public actions.
// Do not attach a second listener here: that would undo/redo twice per click.
window.addEventListener("keydown",e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
 const key=e.key.toLowerCase();
 if(key==="z"){e.preventDefault();moveFinlabHistory(e.shiftKey?"redo":"undo");}
 else if(key==="y"){e.preventDefault();moveFinlabHistory("redo");}
});

function saveDesign(){
 try{
  const all=JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)||"{}");
  if(true){
   const snapshot={geometrySchemaVersion:state.template==="fin25"&&state.setup==="twin"?23:state.template==="fin37"?14:8,state:cloneData(state),referenceImage,referenceCalibration,referenceOrientation,referenceVisible,referenceOpacity,outlinePoints:cloneData(outlinePoints),foilSpline:cloneData(foilSpline),frontSpline:cloneData(frontSpline),importedOutline:cloneData(importedOutline),importedAspect,quadFin:state.setup==="quad"?quadFin:null,quadRatio:state.setup==="quad"?quadRatio:null,quadMode:state.setup==="quad"?quadMode:null,quadBoxBase:state.setup==="quad"?quadBoxBase:null,quadBoxes:state.setup==="quad"?cloneData(quadBoxes):null,quadBoxPositions:state.setup==="quad"?cloneData(quadBoxPositions):null};
   const activeKey=designKey(),previousSnapshot=all[activeKey];
   queueFinlabHistory(historyKey(),previousSnapshot,snapshot);
   all[activeKey]=snapshot;
   if(state.setup==="thruster"){
    // Thruster side and center share all dimensional/outline data.
    // Only the foil profile and role-specific foil type remain independent.
    const otherType=state.finType==="side"?"center":"side";
    const otherKey="thruster:"+otherType;
    const previous=all[otherKey];
    const otherState={...(previous?.state||snapshot.state),...cloneData(state),finType:otherType,foilType:otherType==="center"?"symmetric":"flat"};
    all[otherKey]={
     geometrySchemaVersion:13,
     state:otherState,
     outlinePoints:cloneData(outlinePoints),
     foilSpline:cloneData(previous?.foilSpline??foilSpline),
     frontSpline:cloneData(frontSpline),
     importedOutline:cloneData(importedOutline),
     importedAspect
    };
   }
  }
  if(state.setup==="quad"){rememberActiveQuadBoxPosition();all._quad={ratio:quadRatio,mode:quadMode,boxes:cloneData(quadBoxes),boxPositions:cloneData(quadBoxPositions)};}
  if(state.setup==="sidebites")all._sidebitesTemplate=state.template;
  all._activeSetup=state.setup;
  localStorage.setItem(DESIGN_STORAGE_KEY,JSON.stringify(all));
 }catch(err){console.warn("FINLAB: automatische Speicherung nicht möglich",err);}
}
window.finlabSaveDesign=()=>saveDesign();
function finishFinlabHistoryAction(){saveDesign();if(state.setup==="sidebites")commitPendingHistory(historyKey());}
function restoreDesign(setup,finType){try{const all=JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)||"{}");if(setup==="quad"&&all._quad){quadRatio=Math.max(.4,Math.min(1,Number(all._quad.ratio)||.75));quadMode=all._quad.mode==="individual"?"individual":"proportional";if(all._quad.boxes)quadBoxes={front:all._quad.boxes.front||"futures",rear:all._quad.boxes.rear||"futures-half"};if(all._quad.boxPositions)quadBoxPositions=cloneData(all._quad.boxPositions);}const key=designKey(setup,finType);let saved=all[key];if(!saved&&setup==="single"){const legacy=all[setup+":"+finType];if(legacy?.state?.template===state.template){saved=cloneData(legacy);all[key]=saved;localStorage.setItem(DESIGN_STORAGE_KEY,JSON.stringify(all));}}if(!saved)return false;state={...state,...saved.state,setup,finType};if(setup==="quad"){if(!all._quad?.boxPositions)quadBoxPositions[quadFin]={basePosition:Number(state.basePosition??35),baseLateral:Number(state.baseLateral??0)};applyActiveQuadBoxPosition();}const migratedBasePosition=Number(state.basePosition)===25;if(migratedBasePosition)state.basePosition=35;
 const migratedKeelBevelDefault=state.template==="fin25"&&Number(state.keelBevelCut)===0&&Number(state.keelBevelHeight)===12;if(migratedKeelBevelDefault)state.keelBevelCut=keelBevelDefaults.cut;
 const isBuiltIn=["fin37","fin25","fin7","fin15","fin21","fin20"].includes(state.template);
 if(state.template==="fin25"&&setup==="twin"&&(saved.geometrySchemaVersion||0)<12){
  const src=sourceSplines.fin25.segments[2],targetY=Math.min(src[0][1],src[3][1]+Math.max(0,Math.min(50,Number(state.keelBevelHeight)||0)));
  const startX=trimBezierAtY(src,targetY)[3][0],oldEnd=sourceSplines.fin25.base-Math.max(0,Math.min(100,Number(state.keelBevelCut)||0));
  state.keelBevelCut=Math.max(0,Math.min(200,startX-oldEnd));
  saved.state.keelBevelCut=state.keelBevelCut;saved.geometrySchemaVersion=12;all[key]=saved;
 }
 const expectedGeometryVersion=state.template==="fin37"?(14):(state.template==="fin25"&&setup==="twin"?23:8);
 if(isBuiltIn&&saved.geometrySchemaVersion!==expectedGeometryVersion){
  // Rebuild legacy built-in outlines from the canonical source once.
  // Preserve dimensions/settings, but discard coordinates corrupted by prior migrations.
  outlinePoints=defaultOutline();
  if(state.template==="fin25"&&setup==="twin"&&outlinePoints?.base)state.base=outlinePoints.base;
  saved.outlinePoints=cloneData(outlinePoints);saved.geometrySchemaVersion=expectedGeometryVersion;
  all[key]=saved;localStorage.setItem(DESIGN_STORAGE_KEY,JSON.stringify(all));
 }else{
  outlinePoints=cloneData(saved.outlinePoints)||null;
  if(outlinePoints?.segments)migrateOutlineToCanonical(outlinePoints,state.template);
 }
 if(state.template==="fin37")ensureFin37NativeOrientation();
 foilSpline=cloneData(saved.foilSpline)||foilSpline;frontSpline=cloneData(saved.frontSpline)??null;importedOutline=cloneData(saved.importedOutline)||null;importedAspect=Number(saved.importedAspect)||1;referenceImage=saved.referenceImage||null;referenceCalibration=saved.referenceCalibration||null;referenceOrientation=Array.isArray(saved.referenceOrientation)&&saved.referenceOrientation.length===6?saved.referenceOrientation:[1,0,0,1,0,0];referenceVisible=saved.referenceVisible!==false;referenceOpacity=Number.isFinite(saved.referenceOpacity)?saved.referenceOpacity:.45;syncReferenceImage();if(migratedBasePosition||migratedKeelBevelDefault)saveDesign();return true;
 }catch(err){console.warn("FINLAB: gespeicherter Entwurf konnte nicht geladen werden",err);return false;}}
function prepareSetupEntry(setup){/* Designs bleiben setupübergreifend gespeichert. */}
function setFinTypeVisibility(){syncQuadControls();
 const finWrap=$("fin-type-field"),templateSelect=$("template"),templateFixed=$("template-fixed");
 const hasTemplateChoice=state.setup==="sidebites";
 const bevelCard=$("keel-bevel-controls");if(bevelCard)bevelCard.hidden=!(state.setup==="twin"&&state.template==="fin25");
 if(finWrap)finWrap.hidden=state.setup!=="thruster";
 if(templateSelect){
  templateSelect.hidden=!hasTemplateChoice;
  templateSelect.innerHTML=state.setup==="sidebites"?'<option value="fin37">Sidebite · Fin 37</option><option value="fin21">Sidebite · Fin 21 · 2.5″</option><option value="fin20">Sidebite · Fin 20 · 2.75″</option>':'<option value="fin7">Fin 7 · Longboard</option><option value="fin15">Fin 15 · Longboard</option>';
  templateSelect.value=state.template;
 }
 if(templateFixed){
  templateFixed.hidden=hasTemplateChoice;
  templateFixed.textContent=state.setup==="single"?(state.template==="fin15"?"Fin 15 · Pivot":"Fin 7 · Raked"):state.setup==="thruster"?"Fin 37 · Thruster":state.setup==="quad"?"Fin 37 · Quad":"Fin 25 · Keel";
 }
}
function enforceSetupRules(){
 if(state.setup==="thruster"){if(!["side","center"].includes(state.finType))state.finType="side";state.template="fin37";state.foilType=state.finType==="center"?"symmetric":"flat";}
 else if(state.setup==="quad"){state.finType="side";state.template="fin37";state.foilType="flat";}
 else if(state.setup==="twin"){state.finType="side";state.template="fin25";state.foilType="flat";}
 else if(state.setup==="sidebites"){state.finType="side";if(!["fin37","fin21","fin20"].includes(state.template))state.template="fin37";state.foilType="flat";}
 else {state.finType="center";if(!["fin7","fin15"].includes(state.template))state.template="fin7";state.foilType="symmetric";}
 setFinTypeVisibility();
}
function startFreshSetup(setup){state.setup=setup;state.finType=setup==="thruster"||setup==="single"?"center":"side";state.template=setup==="single"?"fin7":setup==="twin"?"fin25":setup==="sidebites"?(["fin37","fin21","fin20"].includes(state.template)?state.template:"fin37"):"fin37";state.foilType=state.setup==="single"||state.finType==="center"?"symmetric":"flat";Object.assign(state,presets[state.finType]);outlinePoints=null;frontSpline=null;referenceImage=null;referenceCalibration=null;referenceOrientation=[1,0,0,1,0,0];referenceVisible=true;referenceOpacity=.45;syncReferenceImage();foilSpline=[[[0,0],[.10,.34],[.22,.86],[.38,1]],[[.38,1],[.58,1],[.84,.28],[1,0]]];importedOutline=null;importedAspect=1;selectedPoint=null;dragPoint=null;frontSelection=null;frontDrag=null;foilSelection=null;foilDrag=null;state.basePosition=35;state.baseLateral=0;state.keelBevelCut=keelBevelDefaults.cut;state.keelBevelHeight=keelBevelDefaults.height;setFinTypeVisibility();$("finType").value=state.finType;$("foilType").value=state.foilType;$("template").value=state.template;$("base-position").value=35;$("base-position-value").value=fmtNum(35);$("base-lateral").value=0;$("base-lateral-value").value=fmtNum(0);$("base-position-out").textContent="35%";$("base-lateral-out").textContent="0 mm";$("base-position-controls").hidden=true;$("base-position-toggle").textContent="Position anpassen";$("outline-file").value="";$("outline-status").textContent="Standard-Outline aktiv";templateValues();try{const all=JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)||"{}");delete all[designKey(setup,state.finType)];localStorage.setItem(DESIGN_STORAGE_KEY,JSON.stringify(all));}catch(err){console.warn("FINLAB: Setup-Entwurf konnte nicht zurückgesetzt werden",err);}saveDesign();}
function restoreControlsFromState(){if(state.setup==="quad"&&quadFin==="front")quadBoxBase=Number(state.base)||null;$("finType").value=state.finType;$("setup").value=state.setup;$("box").value=state.box;syncBoxChooser();$("foilType").value=state.foilType;$("template").value=state.template;$("base-position").value=fmtNum(state.basePosition??35);if($("base-position-value"))$("base-position-value").value=fmtNum(state.basePosition??35);$("base-lateral").value=fmtNum(state.baseLateral??0);if($("base-lateral-value"))$("base-lateral-value").value=fmtNum(state.baseLateral??0);$("base-position-out").textContent=fmtNum(state.basePosition??35)+"%";$("base-lateral-out").textContent=fmtLength(state.baseLateral??0)+" "+unitLabel();setFinTypeVisibility();syncInputs();}
const definitions=[["height","Height",1,600,1],["base","Root chord",55,240,1],["tip","Tip chord",0,110,1],["sweep","Sweep / Rake",-100,100,1],["thickness","Max. thickness",3,18,.5],["cant","Cant angle",-5,15,.5]];
const foilDefs=[["concavity","Innenkonkavität",0,3,.1]];
function buildControls(){ $("shape-controls").innerHTML=definitions.slice(0,4).filter(([id])=>id!=="tip").map(field).join("");$("foil-controls").innerHTML=definitions.slice(4).map(field).join("");bindRanges();bindQuadControls();}
function bindQuadControls(){if(!$("quad-fin-controls"))return;$("quad-fin-role").addEventListener("change",e=>switchQuadFin(e.target.value));const applyRatio=(v,final=false)=>{quadRatio=Math.max(.4,Math.min(1,(Number(v)||75)/100));$("quad-ratio").value=fmtNum(quadRatio*100);$("quad-ratio-value").value=fmtNum(quadRatio*100);$("quad-ratio-out").textContent=fmtNum(quadRatio*100)+" %";if(state.setup==="quad"&&quadFin==="rear"&&quadMode==="proportional"){if(quadRatioFrame)cancelAnimationFrame(quadRatioFrame);quadRatioFrame=requestAnimationFrame(()=>{quadRatioFrame=0;deriveQuadRear();update({interactive:!final});if(final)saveDesign();});}else if(final)saveDesign();syncQuadControls();};$("quad-ratio").addEventListener("input",e=>applyRatio(e.target.value,false));$("quad-ratio").addEventListener("change",e=>applyRatio(e.target.value,true));$("quad-ratio-value").addEventListener("change",e=>applyRatio(e.target.value,true));$("quad-reset-rear").addEventListener("click",()=>{quadMode="proportional";if(quadFin!=="rear")switchQuadFin("rear");else{deriveQuadRear();restoreControlsFromState();update();}saveDesign();syncQuadControls();});}
function switchQuadFin(role){if(state.setup!=="quad"||!["front","rear"].includes(role)||role===quadFin)return;saveDesign();quadFin=role;if(role==="rear"){if(quadMode==="proportional"){if(!deriveQuadRear()){quadFin="front";return;}}else if(!restoreDesign("quad","side"))deriveQuadRear();}else if(!restoreDesign("quad","side")){quadFin="front";deriveQuadRear();}if(quadFin==="front")quadBoxBase=Number(state.base)||null;applyActiveQuadBoxPosition();state.box=quadBoxes[quadFin]||"futures";restoreControlsFromState();syncQuadControls();$("model-label").textContent="Quad · "+(quadFin==="front"?"Frontfin":"Rearfin");syncQuadControls();update();}
function field([id,label,min,max,step]){return `<div class="range-field"><div><label for="${id}">${label}</label><output id="${id}-out"></output></div><div class="range-input-row"><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${fmtNum(state[id]??0)}"><input class="value-input" type="number" id="${id}-value" min="${fmtLength(min)}" max="${fmtLength(max)}" step="any" value="${fmtLength(state[id]??0)}" aria-label="${label} als Zahlenwert in ${unitLabel()}"></div></div>`;}
let controlFrame=0;
function applyControlValue(id,value){
 markQuadRearEdited();
 const def=[...definitions,...foilDefs].find(d=>d[0]===id);if(!def)return;
 const [,label,min,max]=def;let next=Number(value);if(!Number.isFinite(next))return;next=Math.max(min,Math.min(max,next));
 const old=Number(state[id]??0);if(next===old)return;
  const freeSingleFin=["fin7","fin15","fin37","fin21","fin20"].includes(state.template)&&isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform";
  const bezierParameterGeometry=freeSingleFin||state.template==="fin37"||(state.setup==="twin"&&state.template==="fin25");
  if(id==="height"){
   const scale=next/old;
   if(bezierParameterGeometry){
    const shape=getOutlinePoints();
    // In freeform mode the Bézier spline is the source geometry. Scale its
    // span coordinates (including tangent handles) around the root datum so
    // the 2D outline, anchors and 3D mesh all use the same physical geometry.
    shape.segments.forEach(seg=>seg.forEach(p=>{p[1]*=scale;}));
    shape.height=Math.max(1,(shape.height||old)*scale);
   }
   if(frontSpline)frontSpline.forEach(seg=>seg.forEach(p=>p[1]*=scale));
  }
  if(id==="base"&&bezierParameterGeometry){
   const shape=getOutlinePoints(),segs=shape.segments||[],rootX=segs[0]?.[0]?.[0]??0,scale=next/old;
   // Root-chord changes are horizontal (X) scaling, never spanwise (Y).
   // Apply the same rule to Fin 37 and the special Fin 25 keel geometry.
   // Scale every anchor and tangent around the leading-edge root datum.
   segs.forEach(seg=>seg.forEach(p=>{p[0]=rootX+(p[0]-rootX)*scale;}));
   shape.base=Math.max(1,(shape.base||old)*scale);
  }
 if(id==="thickness"){const front=getFrontSpline(),scale=next/old;front.forEach(seg=>seg.forEach(p=>p[0]*=scale));}
 state[id]=next;
 if(freeSingleFin)syncFreeformOutlineGeometry();
 if($(id))$(id).value=fmtNum(next);if($(id+"-value")&&document.activeElement!==$(id+"-value"))$(id+"-value").value=fmtLength(next);
 if($(id+"-out"))$(id+"-out").textContent=fmtLength(next)+(id==="cant"?"°":" "+unitLabel());
 if(!controlFrame)controlFrame=requestAnimationFrame(()=>{controlFrame=0;update({interactive:true});});
}
function bindRanges(){[...definitions,...foilDefs].forEach(([id])=>{const range=$(id),number=$(id+"-value");if(!range)return;range.addEventListener("input",()=>applyControlValue(id,range.value));range.addEventListener("change",()=>{update();finishFinlabHistoryAction();});if(number){number.addEventListener("input",()=>{if(number.value!=="")applyControlValue(id,parseLength(number.value));});number.addEventListener("change",()=>{const v=parseLength(number.value);if(Number.isFinite(v))applyControlValue(id,v);number.value=fmtLength(state[id]);update();finishFinlabHistoryAction();});}});}
function templateValues(){frontSpline=null;const values={fin37:{height:114.3,base:110.8251,tip:0,sweep:0},fin25:{height:126.9996,base:194.1022,tip:0,sweep:0},fin7:{height:254,base:183.8071,tip:0,sweep:0},fin15:{height:254,base:180.8438,tip:0,sweep:0},fin21:{height:63.5,base:211.8296439,tip:0,sweep:0},fin20:{height:69.85,base:134.2954472,tip:0,sweep:0}};if(state.setup==="sidebites"&&state.template==="fin37"){const scale=95/sourceSplines.fin37.base;Object.assign(state,{height:sourceSplines.fin37.height*scale,base:95,tip:0,sweep:0});}else{const v=values[state.template];if(v)Object.assign(state,v);}if(state.setup==="twin"&&state.template==="fin25"){const keel=keelBevelGeometry(getOutlinePoints().segments,state.keelBevelCut,state.keelBevelHeight);if(Number.isFinite(keel.rootChord))state.base=keel.rootChord;}syncInputs();}
function syncInputs(){[...definitions,...foilDefs].forEach(([id])=>{if($(id))$(id).value=fmtNum(state[id]??0);if($(id+"-value"))$(id+"-value").value=fmtLength(state[id]??0);});syncKeelBevelControls();}
$("finType").addEventListener("change",e=>{
 if(state.setup!=="thruster")return;
 const next=e.target.value;if(next===state.finType)return;
 saveDesign();
 const restored=restoreDesign(state.setup,next);
 state.finType=next;state.foilType=next==="center"?"symmetric":"flat";
 if(!restored){state.template="fin37";outlinePoints=defaultOutline();frontSpline=null;importedOutline=null;importedAspect=1;}
 restoreControlsFromState();enforceSetupRules();update();requestAnimationFrame(()=>applyViewLayout(document.querySelector(".tab.active")?.dataset.tab||"shape"));
});
$("template").addEventListener("change",e=>{
 if(state.setup==="sidebites"&&["fin37","fin21","fin20"].includes(e.target.value)){
  const next=e.target.value;if(next===state.template)return;saveDesign();commitPendingHistory(historyKey());state.template=next;
  const restored=restoreDesign("sidebites","side");
  if(!restored){state.setup="sidebites";state.finType="side";state.template=next;outlinePoints=null;frontSpline=null;importedOutline=null;importedAspect=1;templateValues();}
  enforceSetupRules();restoreControlsFromState();renderExportFinList();update();saveDesign();refreshHistoryButtons();return;
 }
 if(state.setup!=="single"||!["fin7","fin15"].includes(e.target.value)){enforceSetupRules();syncOutlineEditorMode();restoreControlsFromState();return;}
 state.template=e.target.value;importedOutline=null;importedAspect=1;outlinePoints=null;$("outline-status").textContent="Blending-Curves-inspirierte Startkontur";templateValues();syncOutlineEditorMode();update();
});
$("foilType").addEventListener("change",e=>{state.foilType=e.target.value;update();});
$("setup").addEventListener("change",e=>{
 if(e.target.value===state.setup)return;
 saveDesign();
 if(e.target.value==="quad"){quadFin="front";quadRatio=.75;quadMode="proportional";quadBoxBase=null;quadBoxes={front:"futures",rear:"futures-half"};}
 startFreshSetup(e.target.value);enforceSetupRules();syncOutlineEditorMode();ensureFin37NativeOrientation();state.basePosition=35;restoreControlsFromState();saveDesign();$("model-label").textContent=e.target.selectedOptions[0].text+" · "+(state.finType==="center"?"Centerfin":"Sidefin");update();requestAnimationFrame(()=>applyViewLayout(document.querySelector(".tab.active")?.dataset.tab||"shape"));
});
function quadBoxSystem(value){return value==="fcs1"?"fcs":value==="usbox"?"usbox":"futures";}
function syncQuadBoxRole(role){
 const value=quadBoxes[role]||"futures",system=quadBoxSystem(value),depth=value==="futures-half"?"half":"threequarter";
 const select=$(role==="front"?"quad-box-front":"quad-box-rear"),group=$(role==="front"?"quad-front-depth-group":"quad-rear-depth-group");
 if(select)select.value=system;
 if(group){group.hidden=system!=="futures";group.style.display=system==="futures"?"block":"none";}
 document.querySelectorAll('input[name="quad-'+role+'-depth"]').forEach(input=>{input.checked=input.value===depth;});
}
function syncBoxChooser(){
 const system=$("box-system"),depthGroup=$("future-depth-group"),quadGroup=$("quad-box-controls");
 if(!system||!depthGroup)return;
 const isQuad=state.setup==="quad",systemField=$("box-system-field");
 if(systemField){systemField.hidden=isQuad;systemField.style.display=isQuad?"none":"";}
 if(quadGroup){quadGroup.hidden=!isQuad;quadGroup.style.display=isQuad?"block":"none";}
 if(isQuad){syncQuadBoxRole("front");syncQuadBoxRole("rear");depthGroup.hidden=true;depthGroup.style.display="none";return;}
 depthGroup.style.display="";system.value=state.box==="fcs1"?"fcs":state.box==="usbox"?"usbox":"futures";
 depthGroup.hidden=system.value!=="futures";depthGroup.style.display=system.value==="futures"?"block":"none";
 const depth=state.box==="futures-half"?"half":"threequarter";
 document.querySelectorAll('input[name="future-depth"]').forEach(input=>{input.checked=input.value===depth;});
}
function applyBoxChoice(){
 const system=$("box-system").value;
 if(system==="fcs")state.box="fcs1";
 else if(system==="usbox")state.box="usbox";
 else state.box=document.querySelector('input[name="future-depth"]:checked')?.value==="half"?"futures-half":"futures";
 $("box").value=state.box;syncBoxChooser();updateFinBase();saveDesign();
}
function applyQuadBoxChoice(role){
 const system=$(role==="front"?"quad-box-front":"quad-box-rear").value;
 const depth=document.querySelector('input[name="quad-'+role+'-depth"]:checked')?.value||"threequarter";
 const value=system==="fcs"?"fcs1":system==="usbox"?"usbox":depth==="half"?"futures-half":"futures";
 quadBoxes[role]=value;
 if(state.setup==="quad"&&quadFin===role){state.box=value;$("box").value=value;updateFinBase();update();}
 syncBoxChooser();saveDesign();
}
$("box-system").addEventListener("change",applyBoxChoice);
$("quad-box-front").addEventListener("change",()=>applyQuadBoxChoice("front"));
document.addEventListener("click",e=>{const button=e.target.closest("[data-quad-show]");if(!button||state.setup!=="quad")return;switchQuadFin(button.dataset.quadShow);});
$("quad-box-rear").addEventListener("change",()=>applyQuadBoxChoice("rear"));
document.querySelectorAll('input[name="future-depth"]').forEach(input=>input.addEventListener("change",applyBoxChoice));
document.querySelectorAll('input[name="quad-front-depth"],input[name="quad-rear-depth"]').forEach(input=>input.addEventListener("change",e=>applyQuadBoxChoice(e.target.name.includes("front")?"front":"rear")));
$("box").addEventListener("change",e=>{state.box=e.target.value;syncBoxChooser();updateFinBase();saveDesign();});
function applyBasePosition(v){state.basePosition=Math.max(0,Math.min(100,Number(v)));rememberActiveQuadBoxPosition();$("base-position").value=fmtNum(state.basePosition);$("base-position-value").value=fmtNum(state.basePosition);$("base-position-out").textContent=fmtNum(state.basePosition)+"%";updateFinBase();}
$("base-position").addEventListener("input",e=>applyBasePosition(e.target.value));$("base-position").addEventListener("change",()=>{update();finishFinlabHistoryAction();});$("base-position-value").addEventListener("input",e=>{if(e.target.value!=="")applyBasePosition(e.target.value);});$("base-position-value").addEventListener("change",()=>{update();finishFinlabHistoryAction();});
function applyBaseLateral(v){state.baseLateral=Math.max(-5,Math.min(5,Number(v)));rememberActiveQuadBoxPosition();$("base-lateral").value=fmtNum(state.baseLateral);$("base-lateral-value").value=fmtNum(state.baseLateral);$("base-lateral-out").textContent=(state.baseLateral>0?"+":"")+fmtLength(state.baseLateral)+" "+unitLabel();updateFinBase();}
$("base-lateral").addEventListener("input",e=>applyBaseLateral(e.target.value));$("base-lateral").addEventListener("change",()=>{update();finishFinlabHistoryAction();});$("base-lateral-value").addEventListener("input",e=>{if(e.target.value!=="")applyBaseLateral(e.target.value);});$("base-lateral-value").addEventListener("change",()=>{update();finishFinlabHistoryAction();});
$("base-position-toggle").addEventListener("click",()=>{$("base-position-controls").hidden=!$("base-position-controls").hidden;$("base-position-toggle").textContent=$("base-position-controls").hidden?"Position anpassen":"Position schließen";});
let scene,camera,renderer,controls,finMesh,finBaseGroup,grid,viewMode="3d";
let samplingDiagnosticGroup=null,samplingFoilGrid=null,contourIntersectionNotice=null;
function setContourIntersectionNotice(visible){
 const host=document.getElementById("viewport");if(!host)return;
 if(!contourIntersectionNotice){
  contourIntersectionNotice=document.createElement("div");
  contourIntersectionNotice.className="contour-intersection-notice";
  contourIntersectionNotice.setAttribute("role","alert");
  contourIntersectionNotice.setAttribute("aria-live","assertive");
  contourIntersectionNotice.innerHTML='<strong>Keine realistische Finnenform möglich</strong><span>Leading Edge und Trailing Edge schneiden sich. Bitte korrigiere die Konturen, damit eine 3D-Darstellung erzeugt werden kann.</span>';
  host.appendChild(contourIntersectionNotice);
 }
 contourIntersectionNotice.hidden=!visible;
}
let foilBuildNotice=null;
function setFoilBuildNotice(diagnostic){
 const host=document.getElementById("viewport");if(!host)return;
 if(!diagnostic){if(foilBuildNotice)foilBuildNotice.hidden=true;return;}
 if(!foilBuildNotice){
  foilBuildNotice=document.createElement("div");foilBuildNotice.className="foil-build-notice";foilBuildNotice.setAttribute("role","alert");foilBuildNotice.setAttribute("aria-live","assertive");
  const title=document.createElement("strong"),summary=document.createElement("span"),details=document.createElement("small");
  foilBuildNotice.append(title,summary,details);host.appendChild(foilBuildNotice);
 }
 const title=foilBuildNotice.querySelector("strong"),summary=foilBuildNotice.querySelector("span"),details=foilBuildNotice.querySelector("small");
 if(diagnostic.kind==="section-intersections"){
  title.textContent="3D-Aufbau abgebrochen: Querschnitte überschneiden sich";
  summary.textContent=diagnostic.crossings+" sich kreuzende Querschnittspaare bei "+diagnostic.stations+" Stationen erkannt. Die Finnenkontur bleibt unverändert.";
  details.textContent="Betroffene Stationen (Auswahl): "+diagnostic.crossingPairs.slice(0,10).map(p=>p.a+" ↔ "+p.b).join(", ")+". Rote Markierungen im 3D-Fenster zeigen die betroffenen Querschnitte.";
 }else if(diagnostic.kind==="contour-self-intersection"){
  title.textContent="3D-Aufbau abgebrochen: Kontur schneidet sich selbst";
  summary.textContent=diagnostic.label+" überschneidet sich in den Segmenten "+diagnostic.segments.join(" und ")+".";
  details.textContent="Bitte prüfe den betreffenden Konturabschnitt. Die Kontur wurde nicht automatisch verändert.";
 }else if(diagnostic.kind==="leading-trailing-intersection"){
  title.textContent="3D-Aufbau abgebrochen: Konturen schneiden sich";
  summary.textContent="Leading Edge und Trailing Edge überschneiden sich.";
  details.textContent="Bitte korrigiere die Konturen, damit eine 3D-Darstellung erzeugt werden kann.";
 }else{
  title.textContent="3D-Aufbau abgebrochen: Geometrieproblem";
  summary.textContent=diagnostic.station!==undefined?"Querschnitt an Station "+diagnostic.station+" ist degeneriert.":"Die Spine-Stationen "+(diagnostic.stations||[]).join(" und ")+" fallen zusammen.";
  details.textContent="Die Kontur wurde nicht automatisch verändert.";
 }
 foilBuildNotice.hidden=false;
}
function syncSamplingVisibility(){const diag=document.getElementById('sampling-toggle'),foil=document.getElementById('foil-grid-toggle');if(samplingDiagnosticGroup)samplingDiagnosticGroup.visible=diag?diag.checked:true;if(samplingFoilGrid)samplingFoilGrid.visible=foil?foil.checked:true;}
function bindSamplingControls(){const diag=document.getElementById('sampling-toggle'),foil=document.getElementById('foil-grid-toggle');if(diag)diag.addEventListener('change',syncSamplingVisibility);if(foil)foil.addEventListener('change',syncSamplingVisibility);}
window.finlabGetGridVisible=()=>!!grid?.visible;
window.finlabSetGridVisible=visible=>{if(!grid)return false;grid.visible=!!visible;return grid.visible;};
function applyViewLayout(tab){const grid=document.querySelector(".views-grid");if(!grid)return;const mode=tab==="foil"?"profile":tab==="shape"?"shape":"all";grid.dataset.viewLayout=mode;const cards=[...grid.querySelectorAll(":scope > .view-card")];const top=cards.find(el=>el.querySelector("#top-view")),front=cards.find(el=>el.querySelector("#front-view")),side=cards.find(el=>el.querySelector("#side-view")),model=cards.find(el=>el.classList.contains("view-3d-card"));const show=(el,visible)=>{if(!el)return;if(visible){el.style.removeProperty("display");el.removeAttribute("hidden");}else{el.style.setProperty("display","none","important");el.setAttribute("hidden","");}};grid.classList.remove("view-mode-shape","view-mode-profile");if(mode==="shape"){grid.classList.add("view-mode-shape");show(top,false);show(front,false);show(side,true);show(model,true);}else if(mode==="profile"){grid.classList.add("view-mode-profile");show(top,true);show(front,true);show(side,false);show(model,true);}else{cards.forEach(el=>show(el,true));}if(renderer)requestAnimationFrame(resize);}
applyViewLayout(document.querySelector(".tab.active")?.dataset.tab||"shape");
const controlsPanel=document.querySelector(".controls");document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab,.tab-panel").forEach(n=>n.classList.remove("active"));b.classList.add("active");$("panel-"+b.dataset.tab).classList.add("active");controlsPanel?.classList.toggle("export-mode",b.dataset.tab==="export");applyViewLayout(b.dataset.tab);}));
state.basePosition=35;
state.baseLateral=0;
function init3d(){const host=$("viewport");try{scene=new THREE.Scene();scene.background=new THREE.Color("#14232c");camera=new THREE.PerspectiveCamera(35,1,.1,3000);camera.position.set(220,170,260);renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;host.innerHTML="";host.appendChild(renderer.domElement);contourIntersectionNotice=null;setContourIntersectionNotice(false);controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;scene.add(new THREE.HemisphereLight(0xffffff,0x53616a,2));const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(120,180,150);scene.add(key);const fill=new THREE.DirectionalLight(0x8fb6c4,1.1);fill.position.set(-150,30,-100);scene.add(fill);grid=new THREE.GridHelper(260,26,0x52636a,0x30434c);grid.rotation.x=Math.PI/2;grid.position.set(0,0,-15);scene.add(grid);resize();if(window.ResizeObserver)new ResizeObserver(resize).observe(host);else window.addEventListener("resize",resize);animate();}catch(err){host.innerHTML='<div class="preview-error"><strong>3D-Vorschau konnte nicht gestartet werden.</strong><span>'+String(err.message||err)+'</span><small>Bitte Safari neu laden oder WebGL in den Geräteeinstellungen prüfen.</small></div>';console.error("FINLAB 3D init:",err);}}
function resize(){if(!renderer)return;const w=$("viewport").clientWidth,h=$("viewport").clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
function fitCameraToFin(){
 if(!camera||!controls||!finMesh)return;
 const bounds=new THREE.Box3().setFromObject(finMesh),sphere=bounds.getBoundingSphere(new THREE.Sphere());
 const center=sphere.center,radius=Math.max(1,sphere.radius);
 const direction=camera.position.clone().sub(controls.target||new THREE.Vector3()).normalize();
 if(!Number.isFinite(direction.length())||direction.length()<.5)direction.set(1,.7,1).normalize();
 const halfFov=THREE.MathUtils.degToRad(camera.fov*.5),halfHorizontal=Math.atan(Math.tan(halfFov)*camera.aspect);
 const limitingHalfFov=Math.max(.05,Math.min(halfFov,halfHorizontal));
 const distance=radius/Math.sin(limitingHalfFov)*1.18;
 controls.target.copy(center);camera.position.copy(center).add(direction.multiplyScalar(distance));
 camera.near=Math.max(.1,distance/1000);camera.far=Math.max(3000,distance*10);camera.updateProjectionMatrix();controls.update();
}
function animate(){requestAnimationFrame(animate);controls?.update();renderer?.render(scene,camera);}
// Editable normalized foil: chordwise x=0..1, normalized half-thickness y=0..1.
let foilSpline=[
 [[0,0],[.10,.34],[.22,.86],[.38,1]],
 [[.38,1],[.58,1],[.84,.28],[1,0]]
];
// Editable front-view thickness envelope. x is half-thickness in mm, y is span in mm.
let frontSpline=null,frontSelection=null,frontDrag=null,foilSelection=null,foilDrag=null;
function defaultFrontSpline(){const h=state.height,t=state.thickness,tipT=state.tip>0?Math.max(.8,t*.08):0;return [[[t,0],[t*.98,h*.28],[Math.max(t*.72,tipT*1.5),h*.78],[tipT,h]]];}
function getFrontSpline(){if(!frontSpline)frontSpline=defaultFrontSpline();if(frontSpline.length){const last=frontSpline[frontSpline.length-1],minimumTipThickness=Math.max(.8,state.thickness*.08);last[3][1]=state.height;if(state.tip>0&&last[3][0]<minimumTipThickness){last[3][0]=minimumTipThickness;last[2][0]=Math.max(last[2][0],minimumTipThickness*1.5);}}return frontSpline;}
function splineExtent(segs,axis){
 let min=Infinity,max=-Infinity;
 for(const seg of segs)for(let i=0;i<=80;i++){const v=bezierValue(seg,i/80)[axis];min=Math.min(min,v);max=Math.max(max,v);}
 return {min,max,span:max-min};
}
function enforceFoilMonotonicity(){
 for(let i=0;i<foilSpline.length;i++){
  const seg=foilSpline[i],start=i===0?0:foilSpline[i-1][3][0],end=i===foilSpline.length-1?1:Math.max(start+.01,seg[3][0]);
  seg[0][0]=start;seg[3][0]=end;
  seg[1][0]=Math.max(start,Math.min(end,seg[1][0]));
  seg[2][0]=Math.max(seg[1][0],Math.min(end,seg[2][0]));
  if(i<foilSpline.length-1)foilSpline[i+1][0][0]=end;
 }
}
function syncProfileParameters(kind){
 const foilMax=Math.max(.001,splineExtent(foilSpline,1).max);
 if(kind==="front"){
  const front=getFrontSpline(),ex=splineExtent(front,0),ey=splineExtent(front,1);
  // Tangent handles shape the thickness curve; fin height remains independently controlled.
  state.thickness=Math.max(.1,ex.max*foilMax);
 }else{
  const front=getFrontSpline(),ex=splineExtent(front,0);
  state.thickness=Math.max(.1,ex.max*foilMax);
 }
 syncInputs();
 [...definitions,...foilDefs].forEach(([id])=>{if($(id+"-out"))$(id+"-out").textContent=fmtLength(state[id]??0)+(id==="cant"?"°":" "+unitLabel());});
}
function bezierValue(seg,t){const u=1-t;return [u*u*u*seg[0][0]+3*u*u*t*seg[1][0]+3*u*t*t*seg[2][0]+t*t*t*seg[3][0],u*u*u*seg[0][1]+3*u*u*t*seg[1][1]+3*u*t*t*seg[2][1]+t*t*t*seg[3][1]];}
function splineValue(segs,t,axis=0,extent=1){const target=Math.max(0,Math.min(extent,t*extent));let i=segs.findIndex(seg=>target>=Math.min(seg[0][axis],seg[3][axis])-1e-7&&target<=Math.max(seg[0][axis],seg[3][axis])+1e-7);if(i<0)i=target<segs[0][0][axis]?0:segs.length-1;const seg=segs[i],ascending=seg[3][axis]>=seg[0][axis];let lo=0,hi=1;for(let k=0;k<42;k++){const mid=(lo+hi)/2,value=bezierValue(seg,mid)[axis];if((value<target)===ascending)lo=mid;else hi=mid;}return bezierValue(seg,(lo+hi)/2);}
function profile(x,totalThickness){const u=Math.max(0,Math.min(1,x)),q=splineValue(foilSpline,u,0,1),half=totalThickness*.5*q[1];if(state.foilType==="symmetric")return {top:half,bottom:-half};if(state.foilType==="flat")return {top:totalThickness*q[1],bottom:0};return {top:totalThickness*.9*q[1],bottom:-(state.concavity||0)*Math.sin(Math.PI*u)};}
function frontThicknessAt(v){const p=splineValue(getFrontSpline(),v,1,state.height);return Math.max(0,p[0]);}

function disposeMeshTree(root){root.traverse(obj=>{if(obj.geometry)obj.geometry.dispose();if(obj.material){if(Array.isArray(obj.material))obj.material.forEach(m=>m.dispose());else obj.material.dispose();}});}
function setGeometryStatus(message,kind="info"){const status=document.querySelector(".status");if(status){status.textContent=message;status.dataset.state=kind;}}
function createFin25BevelCutter(){
 // C–D defines only the Boolean cutting plane. The original outline and foil
 // are meshed first; no straight bevel segment is inserted into the outline.
 const shape=getOutlinePoints(),segs=shape?.segments;
 if(!segs||segs.length<2)throw new Error("Fin 25: aktuelle Bézier-Kontur fehlt."); const src=sourceSplines.fin25,scaleX=state.base/(shape.base||src.base),scaleZ=state.height/(shape.height||src.height);
 const bevel=keelBevelGeometry(segs,state.keelBevelCut,state.keelBevelHeight);
 const C=[bevel.C[0]*scaleX,0,0],D=[bevel.D[0]*scaleX,0,bevel.D[1]*scaleZ];
 const dx=D[0]-C[0],dz=D[2]-C[2],length=Math.hypot(dx,dz);
 if(length<1e-5)throw new Error("Fin 25: Schnittebene C–D ist degeneriert.");
 const theta=-Math.atan2(dz,dx),discardNormal=[Math.sin(theta),Math.cos(theta)];
 const mid=[(C[0]+D[0])/2,0,(C[2]+D[2])/2];
 // At the root, the discarded half-space is the trailing side (x > C).
 const cutter=new THREE.Mesh(new THREE.BoxGeometry(2000,2000,2000),new THREE.MeshBasicMaterial());
 cutter.rotation.y=theta;
 cutter.position.set(mid[0]-discardNormal[0]*1000,0,mid[2]-discardNormal[1]*1000);
 cutter.updateMatrix();
 const geometry=cutter.geometry.clone();geometry.applyMatrix4(cutter.matrix);cutter.geometry.dispose();cutter.material.dispose();
 return geometry;
}
function addFin25CutPlaneOverlay(mesh){
 if(state.setup!=="twin"||state.template!=="fin25")return;
 const bevel=keelBevelGeometry(getOutlinePoints().segments,state.keelBevelCut,state.keelBevelHeight);
 const scaleX=state.base/(getOutlinePoints().base||sourceSplines.fin25.base),scaleZ=state.height/(getOutlinePoints().height||sourceSplines.fin25.height);
 const Cx=bevel.C[0]*scaleX,Cz=0,Dx=bevel.D[0]*scaleX,Dz=bevel.D[1]*scaleZ,half=Math.max(.5,state.thickness/2);
 const group=new THREE.Group();group.name="Fin25-Cut-Plane-Overlay";
 // This group is a visual aid only. Its plane, line and markers must never
 // enter the manufacturing Boolean or STL export.
 group.userData.referenceOnly=true;
 const vertices=[Cx,-half,Cz,Cx,half,Cz,Dx,half,Dz,Dx,-half,Dz];
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
 const plane=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x42d9e8,transparent:true,opacity:.32,side:THREE.DoubleSide,depthTest:false,depthWrite:false}));plane.renderOrder=20;group.add(plane);
 const edgeGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(Cx,0,Cz),new THREE.Vector3(Dx,0,Dz)]);
 const edge=new THREE.Line(edgeGeo,new THREE.LineBasicMaterial({color:0x62f0ff,depthTest:false}));edge.renderOrder=21;group.add(edge);
 for(const [x,z] of [[Cx,Cz],[Dx,Dz]]){const marker=new THREE.Mesh(new THREE.SphereGeometry(1.8,12,8),new THREE.MeshBasicMaterial({color:0xffc36c,depthTest:false}));marker.position.set(x,0,z);marker.renderOrder=22;group.add(marker);}
 mesh.add(group);
}
function freeformSingleFinHasMultipleScanlineIntervals(){
 if(!(["fin7","fin15","fin37","fin21","fin20"].includes(state.template)&&userPrefs.outlineEditMode==="freeform"))return false;
 const n=160,span=outlineSpanY();for(let i=1;i<n;i++){const hits=bezierHitsAt(getOutlinePoints().segments||[],span*i/n);if(hits.length>2)return true;}return false;
}
// Shared dimensional transform for the canonical fin outline.
// Coordinates are in the outline's native X/span plane; side is -1 for LE and +1 for TE.
function finOutlineTransformMetrics(shape,dimensions){
 const segments=shape?.segments||[],first=segments[0]?.[0],last=segments[segments.length-1]?.[3];
 const nativeHeight=Math.max(1,Number(shape?.height)||Number(dimensions?.height)||1);
 const nativeBase=Math.max(1e-6,Number(shape?.base)||Number(dimensions?.base)||1);
 const targetBase=Math.max(1e-6,Number(dimensions?.base)||nativeBase);
 const targetHeight=Math.max(1e-6,Number(dimensions?.height)||nativeHeight);
 const rootCenter=first&&last?(first[0]+last[0])*.5:0;
 return {nativeHeight,nativeBase,targetBase,targetHeight,rootCenter,baseScale:targetBase/nativeBase};
}
function transformFinOutlinePoint(point,{shape,source,state:dimensions,side=0,tipCorrection=0,sweepCorrection=null}={}){
 const m=finOutlineTransformMetrics(shape,dimensions),t=Math.max(0,Math.min(1,Number(point?.[1]||0)/m.nativeHeight));
 const fade=1-t*t*(3-2*t),rootScale=1+(m.baseScale-1)*fade;
 const sweep=Number.isFinite(sweepCorrection)?sweepCorrection:(Number(dimensions?.sweep)||0)-(Number(shape?.sweep)||0);
 const tip=Number(tipCorrection)||0;
 return {x:m.rootCenter+(Number(point[0])-m.rootCenter)*rootScale+sweep*t+Math.sign(side)*tip*t*.5,z:Number(point[1])*m.targetHeight/m.nativeHeight,t,rootWeight:fade};
}
function inverseFinOutlinePoint(point,{shape,state:dimensions,side=0,tipCorrection=0,sweepCorrection=null}={}){
 const m=finOutlineTransformMetrics(shape,dimensions),z=Number(point?.[1]),y=z*m.nativeHeight/m.targetHeight;
 const t=Math.max(0,Math.min(1,y/m.nativeHeight)),fade=1-t*t*(3-2*t),rootScale=1+(m.baseScale-1)*fade;
 const sweep=Number.isFinite(sweepCorrection)?sweepCorrection:(Number(dimensions?.sweep)||0)-(Number(shape?.sweep)||0);
 const tip=Number(tipCorrection)||0;
 const x=m.rootCenter+(Number(point[0])-sweep*t-Math.sign(side)*tip*t*.5-m.rootCenter)/rootScale;
 return [x,y];
}
function validateFinTransformModel(){
 const shape={base:100,height:100,sweep:0,segments:[[[0,0],[0,30],[0,70],[0,100]],[[100,100],[100,70],[100,30],[100,0]]]};
 const dims={base:120,height:150,sweep:20};
 const rootA=transformFinOutlinePoint([0,0],{shape,state:dims,side:-1,tipCorrection:12});
 const rootB=transformFinOutlinePoint([100,0],{shape,state:dims,side:1,tipCorrection:12});
 const tipA=transformFinOutlinePoint([50,100],{shape,state:dims,side:-1,tipCorrection:12});
 if(Math.abs((rootB.x-rootA.x)-120)>1e-6)throw new Error("Root-Chord-Transformation verletzt die Basisbreite.");
 if(Math.abs(tipA.z-150)>1e-6||Math.abs(tipA.x-64)>1e-6)throw new Error("Höhen- oder Sweep-Transformation ist nicht unabhängig.");
 for(const side of [-1,1])for(const point of [[4,0],[18,25],[63,68],[96,100]]){
  const shown=transformFinOutlinePoint(point,{shape,state:dims,side,tipCorrection:12});
  const restored=inverseFinOutlinePoint([shown.x,shown.z],{shape,state:dims,side,tipCorrection:12});
  if(Math.abs(restored[0]-point[0])>1e-8||Math.abs(restored[1]-point[1])>1e-8)throw new Error("Vorwärts- und Rücktransformation sind nicht invers.");
 }
 return true;
}
window.finlabValidateTransform=validateFinTransformModel;
function makeSingleSpineFoilMesh(interactive=false){
 const shape=getOutlinePoints(),segs=shape?.segments||[],src=sourceSplines[state.template]||sourceSplines.fin7;
 if(segs.length<2)throw new Error("Bézier-Kontur fehlt oder ist unvollständig.");
 const span=Math.max(1,shape.height||state.height),shiftCorrection=state.sweep-(shape.sweep||0); // Tip chord is defined at the rightmost point after the shared dimensional transform.
 const bezierSplit=(seg,t)=>{
  const mix=(a,b)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const p01=mix(seg[0],seg[1]),p12=mix(seg[1],seg[2]),p23=mix(seg[2],seg[3]);
  const p012=mix(p01,p12),p123=mix(p12,p23),p=mix(p012,p123);
  return [[[...seg[0]],p01,p012,p], [p,p123,p23,[...seg[3]]]];
 };
 const reverseBezier=seg=>[[...seg[3]],[...seg[2]],[...seg[1]],[...seg[0]]];
 const derivativeRootsX=seg=>{
  // Root-anchored scaling is nonlinear along the span. Bracket every local
  // maximum after applying the exact transform, then refine it numerically.
  const xAt=t=>{const p=bezierPoint(seg,t);return transformFinOutlinePoint(p,{shape,source:src,state,side:outlineSideSign(p),tipCorrection:state.tip-sourceTipWidth,sweepCorrection:shiftCorrection}).x;};
  const roots=[],steps=96,values=Array.from({length:steps+1},(_,i)=>xAt(i/steps));
  for(let i=1;i<steps;i++)if(values[i]>=values[i-1]&&values[i]>=values[i+1]){
   let lo=(i-1)/steps,hi=(i+1)/steps;
   for(let q=0;q<36;q++){const a=lo+(hi-lo)*.38196601125,b=hi-(hi-lo)*.38196601125;if(xAt(a)<xAt(b))lo=a;else hi=b;}
   roots.push((lo+hi)*.5);
  }
  return roots;
 };
 // Find the true rightmost point of the cubic contour, not the nearest of
 // 64 arbitrary samples. Ties at a shared Bezier anchor keep the earlier segment.
 let tipHit=null;
 for(let si=0;si<segs.length;si++){
  const candidates=[0,...derivativeRootsX(segs[si]),1].sort((a,b)=>a-b);
  for(const t of candidates){const p=bezierPoint(segs[si],t),displayX=transformFinOutlinePoint(p,{shape,source:src,state,side:0,tipCorrection:state.tip-sourceTipWidth,sweepCorrection:shiftCorrection}).x;if(!tipHit||displayX>tipHit.displayX+1e-9)tipHit={si,t,p,displayX};}
 }
 if(!tipHit||tipHit.si<0||tipHit.si>segs.length-1)throw new Error("Analytisches X-Maximum der Finnenkontur fehlt.");
 let leftSegments=[],rightSegments=[];
 if(tipHit.t<=1e-8){leftSegments=segs.slice(0,tipHit.si);rightSegments=segs.slice(tipHit.si);}
 else if(tipHit.t>=1-1e-8){leftSegments=segs.slice(0,tipHit.si+1);rightSegments=segs.slice(tipHit.si+1);}
 else{const split=bezierSplit(segs[tipHit.si],tipHit.t);leftSegments=segs.slice(0,tipHit.si).concat([split[0]]);rightSegments=[split[1]].concat(segs.slice(tipHit.si+1));}
 if(!leftSegments.length||!rightSegments.length)throw new Error("Die analytische Spitze teilt die Kontur nicht in zwei Wurzel-zu-Spitze-Kurven.");
 const flattenSegment=(seg,tolerance=.025)=>{
  const out=[bezierPoint(seg,0)],distance=(p,a,b)=>{
   const dx=b[0]-a[0],dy=b[1]-a[1],den=dx*dx+dy*dy;
   if(den<1e-16)return Math.hypot(p[0]-a[0],p[1]-a[1]);
   const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den));
   return Math.hypot(p[0]-(a[0]+t*dx),p[1]-(a[1]+t*dy));
  };
  const recurse=(curve,depth)=>{
   const a=curve[0],b=curve[3],flat=Math.max(distance(curve[1],a,b),distance(curve[2],a,b));
   if(flat<=tolerance||depth>=14){out.push([...b]);return;}
   const halves=bezierSplit(curve,.5);recurse(halves[0],depth+1);recurse(halves[1],depth+1);
  };
  recurse(seg,0);return out;
 };
 const flattenPath=segments=>{
  const points=[];
  segments.forEach((seg,i)=>{const part=flattenSegment(seg);for(let k=0;k<part.length;k++){if(i&&k===0)continue;points.push({x:part[k][0],z:part[k][1]});}});
  return points;
 };
 const transformPath=(points,side)=>{
  const sign=side==="leading"?-1:1;
  return points.map(p=>{const q=transformFinOutlinePoint([p.x,p.z],{shape,source:src,state,side:sign,tipCorrection:state.tip-sourceTipWidth,sweepCorrection:shiftCorrection});return {x:q.x,z:q.z};});
 };
 const arc=path=>{
  if(path.length<2)throw new Error("Leading Edge oder Trailing Edge enthält zu wenige Punkte.");
  let total=0;const out=[{...path[0],d:0}];
  for(let i=1;i<path.length;i++){total+=Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z);out.push({...path[i],d:total});}
  if(total<1e-5)throw new Error("Leading Edge oder Trailing Edge ist degeneriert.");
  return {out,total};
 };
 const sample=(path,t)=>{
  const target=t*path.total;let i=1;
  while(i<path.out.length-1&&path.out[i].d<target)i++;
  const p=path.out[i],q=path.out[i-1],f=(target-q.d)/Math.max(1e-12,p.d-q.d);
  return {x:q.x+(p.x-q.x)*f,z:q.z+(p.z-q.z)*f};
 };
 const A=arc(transformPath(flattenPath(leftSegments),"leading"));
 const B=arc(transformPath(flattenPath(rightSegments.slice().reverse().map(reverseBezier)),"trailing"));
 const stations=interactive?36:120,chordSteps=interactive?18:36,sections=[],center=[];
 for(let i=0;i<=stations;i++){
  const t=i/stations,L=sample(A,t),R=sample(B,t),C={x:(L.x+R.x)*.5,z:(L.z+R.z)*.5};
  center.push(C);sections.push({a:L,b:R,t,length:Math.hypot(R.x-L.x,R.z-L.z)});
 }
 let crossings=0;const crossingPairs=[];
 const orient=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
 const onSegment=(a,b,p)=>p.x>=Math.min(a.x,b.x)-1e-7&&p.x<=Math.max(a.x,b.x)+1e-7&&p.z>=Math.min(a.z,b.z)-1e-7&&p.z<=Math.max(a.z,b.z)+1e-7;
 const intersects=(a,b,c,d)=>{
  const e=1e-7,o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
  if(((o1>e&&o2< -e)||(o1< -e&&o2>e))&&((o3>e&&o4< -e)||(o3< -e&&o4>e)))return true;
  return (Math.abs(o1)<=e&&onSegment(a,b,c))||(Math.abs(o2)<=e&&onSegment(a,b,d))||(Math.abs(o3)<=e&&onSegment(c,d,a))||(Math.abs(o4)<=e&&onSegment(c,d,b));
 };
 const intersectionPoint=(a,b,c,d)=>{
  const rx=b.x-a.x,rz=b.z-a.z,sx=d.x-c.x,sz=d.z-c.z,den=rx*sz-rz*sx;
  if(Math.abs(den)<1e-10)return {x:(a.x+b.x+c.x+d.x)/4,z:(a.z+b.z+c.z+d.z)/4};
  const t=((c.x-a.x)*sz-(c.z-a.z)*sx)/den;
  return {x:a.x+t*rx,z:a.z+t*rz};
 };
 const validateContourPath=(path,label)=>{
  for(let i=0;i<path.out.length-1;i++)for(let j=i+2;j<path.out.length-1;j++){
   if(intersects(path.out[i],path.out[i+1],path.out[j],path.out[j+1])){
    const error=new Error(label+" schneidet sich selbst (Kontursegmente "+i+" und "+j+"). Spine-Foil abgebrochen.");error.code=label==="Leading Edge"?"LE_SELF_INTERSECTION":"TE_SELF_INTERSECTION";error.diagnostics={kind:"contour-self-intersection",label,segments:[i,j]};throw error;
   }
  }
 };
 validateContourPath(A,"Leading Edge");validateContourPath(B,"Trailing Edge");
 // Leading Edge und Trailing Edge dürfen sich nicht kreuzen. Der gemeinsame Endpunkt an der Finnen-Spitze ist erlaubt.
 const samePoint=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)<1e-6;
 for(let i=0;i<A.out.length-1;i++)for(let j=0;j<B.out.length-1;j++){
  const sharedTip=i===A.out.length-2&&j===B.out.length-2&&samePoint(A.out[A.out.length-1],B.out[B.out.length-1]);
  if(sharedTip)continue;
  if(intersects(A.out[i],A.out[i+1],B.out[j],B.out[j+1])){const error=new Error("Leading Edge und Trailing Edge schneiden sich. Keine realistische Finnenform möglich.");error.code="LE_TE_INTERSECTION";error.diagnostics={kind:"leading-trailing-intersection",segments:[i,j]};throw error;}
 }
 const diagnosticSpinePositions=[],diagnosticContourPositions=[],diagnosticNormalPositions=[],diagnosticHitPositions=[],diagnosticCrossingPositions=[],diagnosticCrossingPoints=[];
 const diagLine=(arr,a,b)=>arr.push(a.x,0,a.z,b.x,0,b.z);
 for(let i=1;i<center.length;i++)diagLine(diagnosticSpinePositions,center[i-1],center[i]);
 for(const path of [A,B])for(let i=1;i<path.out.length;i++)diagLine(diagnosticContourPositions,path.out[i-1],path.out[i]);
 const normalEvery=Math.max(1,Math.round(stations/18));
 for(let i=0;i<sections.length;i+=normalEvery){const sec=sections[i];diagLine(diagnosticNormalPositions,sec.a,sec.b);diagnosticHitPositions.push(sec.a.x,0,sec.a.z,sec.b.x,0,sec.b.z);}
 if((sections.length-1)%normalEvery!==0){const sec=sections[sections.length-1];diagnosticHitPositions.push(sec.a.x,0,sec.a.z,sec.b.x,0,sec.b.z);}
 for(let i=0;i<sections.length-1;i++){
  if(sections[i].length<1e-5){const error=new Error("Querschnitt "+i+" besitzt nahezu keine Länge.");error.code="SECTION_DEGENERATE";error.diagnostics={kind:"degenerate-section",station:i};throw error;}
  const ds=Math.hypot(center[i+1].x-center[i].x,center[i+1].z-center[i].z);
  if(ds<1e-6){const error=new Error("Spine-Stationen "+i+" und "+(i+1)+" fallen zusammen.");error.code="SPINE_STATION_COLLAPSE";error.diagnostics={kind:"collapsed-spine-stations",stations:[i,i+1]};throw error;}
  for(let j=i+2;j<sections.length-1;j++){
   if(intersects(sections[i].a,sections[i].b,sections[j].a,sections[j].b)){
    crossings++;const point=intersectionPoint(sections[i].a,sections[i].b,sections[j].a,sections[j].b);
    crossingPairs.push({a:i,b:j,point});
    diagLine(diagnosticCrossingPositions,sections[i].a,sections[i].b);diagLine(diagnosticCrossingPositions,sections[j].a,sections[j].b);
    diagnosticCrossingPoints.push(point.x,0,point.z);
   }
  }
 }
 if(crossings){
  const shown=crossingPairs.slice(0,10).map(p=>p.a+"↔"+p.b).join(", ");
  const error=new Error("Querschnittsüberlappung: "+crossings+" sich kreuzende Querschnittspaare. Betroffene Stationen (Auswahl): "+shown+".");
  error.code="SECTION_INTERSECTIONS";
  error.diagnostics={kind:"section-intersections",crossings,crossingPairs,stations,diagnosticSpinePositions,diagnosticContourPositions,diagnosticNormalPositions,diagnosticHitPositions,diagnosticCrossingPositions,diagnosticCrossingPoints};
  throw error;
 }
 const positions=[],indices=[],gridPositions=[],sectionLines=[];
 const addVertex=(x,y,z)=>{positions.push(x,y,z);return positions.length/3-1;};
 const addQuad=(a,b,c,d)=>indices.push(a,b,d,b,c,d);
 const collapsedTip=sections[stations].length<1e-4;
 const row=chordSteps+1,regularRows=collapsedTip?stations:stations+1,top=[],bottom=[];
 for(let i=0;i<regularRows;i++){
  const sec=sections[i],topRow=[],bottomRow=[];
  // Thickness follows normalized root-to-tip spine station t, not mean endpoint height.
  // This remains continuous even when the spine rises and then bends downward near the tip.
  const thickness=frontThicknessAt(sec.t);
  for(let j=0;j<=chordSteps;j++){
   const u=j/chordSteps,x=sec.a.x+(sec.b.x-sec.a.x)*u,z=sec.a.z+(sec.b.z-sec.a.z)*u,f=profile(u,thickness),cant=state.finType==="side"?z*Math.tan((state.cant||0)*Math.PI/180):0;
   const topIndex=addVertex(x,f.top+cant,z);
   topRow.push(topIndex);
   // At the leading and trailing edges both foil skins meet exactly; share
   // their vertex instead of adding zero-thickness side-wall geometry.
   bottomRow.push((j===0||j===chordSteps)?topIndex:addVertex(x,f.bottom+cant,z));
  }
  top.push(topRow);bottom.push(bottomRow);
 }
 for(let i=0;i<regularRows-1;i++)for(let j=0;j<chordSteps;j++){
  addQuad(top[i][j],top[i+1][j],top[i+1][j+1],top[i][j+1]);
  // Reverse the bottom-skin winding while keeping the quad's perimeter order valid.
  addQuad(bottom[i][j],bottom[i][j+1],bottom[i+1][j+1],bottom[i+1][j]);
 }
 // Root and optional tip caps close the foil shell. Their first/last
 // chordwise cells are triangles because the skins share the LE/TE vertices.
 const root=0;
 indices.push(top[root][1],bottom[root][1],top[root][0]);
 for(let j=1;j<chordSteps-1;j++)addQuad(top[root][j],top[root][j+1],bottom[root][j+1],bottom[root][j]);
 indices.push(top[root][chordSteps-1],top[root][chordSteps],bottom[root][chordSteps-1]);
 if(!collapsedTip){
  const last=regularRows-1;
  indices.push(top[last][0],bottom[last][1],top[last][1]);
  for(let j=1;j<chordSteps-1;j++)addQuad(top[last][j],bottom[last][j],bottom[last][j+1],top[last][j+1]);
  indices.push(top[last][chordSteps-1],bottom[last][chordSteps-1],top[last][chordSteps]);
 }
 let tipVertex=null;
 if(collapsedTip){
  const sec=sections[stations];tipVertex=addVertex((sec.a.x+sec.b.x)*.5,0,(sec.a.z+sec.b.z)*.5);
  const last=regularRows-1;
  for(let j=0;j<chordSteps;j++){
   indices.push(top[last][j],tipVertex,top[last][j+1]);
   indices.push(bottom[last][j],bottom[last][j+1],tipVertex);
  }
  // LE/TE edges are already shared between the two foil skins.
 }
 const every=Math.max(1,Math.round((regularRows-1)/24)),offset=.16;
 for(let i=0;i<regularRows;i+=every){
  for(let j=0;j<chordSteps;j++){
   const a=top[i][j],b=top[i][j+1],c=bottom[i][j],d=bottom[i][j+1];
   sectionLines.push(positions[a*3],positions[a*3+1]+offset,positions[a*3+2],positions[b*3],positions[b*3+1]+offset,positions[b*3+2]);
   sectionLines.push(positions[c*3],positions[c*3+1]-offset,positions[c*3+2],positions[d*3],positions[d*3+1]-offset,positions[d*3+2]);
  }
 }
 const everyChord=Math.max(1,Math.round(chordSteps/8));
 for(let j=0;j<=chordSteps;j+=everyChord)for(let i=0;i<regularRows-1;i++){
  const a=top[i][j],b=top[i+1][j],c=bottom[i][j],d=bottom[i+1][j];
  gridPositions.push(positions[a*3],positions[a*3+1]+offset,positions[a*3+2],positions[b*3],positions[b*3+1]+offset,positions[b*3+2]);
  gridPositions.push(positions[c*3],positions[c*3+1]-offset,positions[c*3+2],positions[d*3],positions[d*3+1]-offset,positions[d*3+2]);
 }
 if(collapsedTip){
  const last=regularRows-1;
  for(let j=0;j<=chordSteps;j+=everyChord){
   const a=top[last][j],b=bottom[last][j];
   gridPositions.push(positions[a*3],positions[a*3+1]+offset,positions[a*3+2],positions[tipVertex*3],positions[tipVertex*3+1],positions[tipVertex*3+2]);
   gridPositions.push(positions[b*3],positions[b*3+1]-offset,positions[b*3+2],positions[tipVertex*3],positions[tipVertex*3+1],positions[tipVertex*3+2]);
  }
 }
 // Reject zero-area triangles and any edge that is not shared by exactly two faces.
 let signedVolume=0;const edgeUse=new Map();
 for(let i=0;i<indices.length;i+=3){
  const ia=indices[i],ib=indices[i+1],ic=indices[i+2];
  const ax=positions[ia*3],ay=positions[ia*3+1],az=positions[ia*3+2],bx=positions[ib*3],by=positions[ib*3+1],bz=positions[ib*3+2],cx=positions[ic*3],cy=positions[ic*3+1],cz=positions[ic*3+2];
  const ux=bx-ax,uy=by-ay,uz=bz-az,vx=cx-ax,vy=cy-ay,vz=cz-az;
  const area=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx);
  if(area<1e-8)throw new Error("Mesh enthält ein degeneriertes Dreieck nahe Index "+i+".");
  signedVolume+=(ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx))/6;
  for(const [a,b] of [[ia,ib],[ib,ic],[ic,ia]]){
   const key=a<b?a+":"+b:b+":"+a,entry=edgeUse.get(key)||{count:0,direction:0};
   entry.count++;entry.direction+=a<b?1:-1;edgeUse.set(key,entry);
  }
 }
 const badEdges=[...edgeUse.values()].filter(e=>e.count!==2||e.direction!==0).length;
 if(badEdges)throw new Error("Mesh-Topologie ungültig: "+badEdges+" offene, nicht-manifold oder inkonsistent orientierte Kanten.");
 if(Math.abs(signedVolume)<1e-6)throw new Error("Mesh besitzt kein belastbares eingeschlossenes Volumen.");
 if(signedVolume<0)for(let i=0;i<indices.length;i+=3){const q=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=q;}
 const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();
 return {geo,gridPositions,sectionLines,diagnosticSpinePositions,diagnosticContourPositions,diagnosticNormalPositions,diagnosticHitPositions,diagnosticCrossingPositions,diagnosticCrossingPoints,stations,crossings,tip:{x:tipHit.p[0],z:tipHit.p[1]},method:"analytic-x-maximum-paired-arclength"};
}
function makeFin7ParametricMesh(interactive=false){
 const shape=getOutlinePoints(),segs=shape?.segments||[],src=sourceSplines.fin7;
 if(segs.length<2)throw new Error("Bézier-Kontur fehlt oder ist unvollständig.");
 const scale=state.base/(shape.base||src.base),tipCorrection=state.tip-sourceTipWidth,shiftCorrection=state.sweep-(shape.sweep||0)*scale;
 const samples=[];
 for(let si=0;si<segs.length;si++){
  const seg=segs[si],y0=seg[0][1],y1=seg[1][1],y2=seg[2][1],y3=seg[3][1];
  const a=-y0+3*y1-3*y2+y3,b=3*y0-6*y1+3*y2,c=-3*y0+3*y1;
  const ts=[0,1];
  const A=3*a,B=2*b,C=c;
  if(Math.abs(A)<1e-12){if(Math.abs(B)>1e-12){const t=-C/B;if(t>1e-8&&t<1-1e-8)ts.push(t);}}
  else{const d=B*B-4*A*C;if(d>=0){const q=Math.sqrt(d),t1=(-B-q)/(2*A),t2=(-B+q)/(2*A);if(t1>1e-8&&t1<1-1e-8)ts.push(t1);if(t2>1e-8&&t2<1-1e-8)ts.push(t2);}}
  for(let k=1;k<32;k++)ts.push(k/32);
  ts.sort((x,y)=>x-y);
  const unique=ts.filter((t,i)=>i===0||t-ts[i-1]>1e-8);
  for(let k=0;k<unique.length;k++){
   if(si>0&&k===0)continue;
   const p=bezierPoint(seg,unique[k]);samples.push({x:p[0],z:p[1]});
  }
 }
 if(samples.length<8)throw new Error("Zu wenige Konturpunkte für die Parametrisierung.");
 let tipIndex=0;
 for(let i=1;i<samples.length;i++)if(samples[i].z>samples[tipIndex].z)tipIndex=i;
 if(tipIndex<2||tipIndex>samples.length-3)throw new Error("Finnen-Spitze lässt sich nicht eindeutig zwischen den beiden Wurzelpunkten bestimmen.");
 const left=samples.slice(0,tipIndex+1),right=samples.slice(tipIndex);
 const arcLength=path=>{let total=0;const lengths=[0];for(let i=1;i<path.length;i++){total+=Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z);lengths.push(total);}return {total,lengths};};
 const L=arcLength(left),R=arcLength(right);
 if(L.total<1e-5||R.total<1e-5)throw new Error("Leading Edge oder Trailing Edge ist degeneriert.");
 const contour=[],uv=[];
 for(let i=0;i<left.length;i++){
  const s=L.lengths[i]/L.total,p=left[i];
  contour.push(new THREE.Vector2(p.x*scale+shiftCorrection*s-tipCorrection*s*.5,p.z));
  uv.push({s,u:.5*s});
 }
 for(let i=1;i<right.length;i++){
  const s=1-R.lengths[i]/R.total,p=right[i];
  contour.push(new THREE.Vector2(p.x*scale+shiftCorrection*s+tipCorrection*s*.5,p.z));
  uv.push({s,u:1-.5*s});
 }
 const n=contour.length;
 if(n<6)throw new Error("Kontur besitzt zu wenige Randpunkte.");
 const orient=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const onSegment=(a,b,p)=>p.x>=Math.min(a.x,b.x)-1e-8&&p.x<=Math.max(a.x,b.x)+1e-8&&p.y>=Math.min(a.y,b.y)-1e-8&&p.y<=Math.max(a.y,b.y)+1e-8;
 const crosses=(a,b,c,d)=>{
  const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b),e=1e-9;
  if(((o1>e&&o2< -e)||(o1< -e&&o2>e))&&((o3>e&&o4< -e)||(o3< -e&&o4>e)))return true;
  if(Math.abs(o1)<=e&&onSegment(a,b,c))return true;
  if(Math.abs(o2)<=e&&onSegment(a,b,d))return true;
  if(Math.abs(o3)<=e&&onSegment(c,d,a))return true;
  if(Math.abs(o4)<=e&&onSegment(c,d,b))return true;
  return false;
 };
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  if(j===i||j===(i+1)%n||i===(j+1)%n)continue;
  if(crosses(contour[i],contour[(i+1)%n],contour[j],contour[(j+1)%n]))throw new Error("Die bearbeitete 2D-Kontur schneidet sich selbst; eine eindeutige UV-Abbildung ist nicht möglich.");
 }
 const faces=THREE.ShapeUtils.triangulateShape(contour,[]);
 if(!faces?.length)throw new Error("Die Finnenkontur konnte nicht trianguliert werden.");
 const triangles=[];let uvSign=0;
 for(const face of faces){
  const ids=face,pa=uv[ids[0]],pb=uv[ids[1]],pc=uv[ids[2]];
  const area=(pb.s-pa.s)*(pc.u-pa.u)-(pb.u-pa.u)*(pc.s-pa.s);
  if(Math.abs(area)<1e-12)throw new Error("Triangulierung enthält ein degeneriertes UV-Dreieck.");
  const sign=Math.sign(area);if(uvSign&&sign!==uvSign)throw new Error("UV-Abbildung würde lokal umklappen; Querschnittsraster wird abgelehnt.");uvSign=sign;
  triangles.push({ids,a:pa,b:pb,c:pc,area});
 }
 const locate=(s,u)=>{
  for(const tri of triangles){
   const {a,b,c,area}=tri;
   const w0=((b.s-s)*(c.u-u)-(b.u-u)*(c.s-s))/area;
   const w1=((c.s-s)*(a.u-u)-(c.u-u)*(a.s-s))/area;
   const w2=1-w0-w1;
   if(w0>=-1e-8&&w1>=-1e-8&&w2>=-1e-8){
    const p0=contour[tri.ids[0]],p1=contour[tri.ids[1]],p2=contour[tri.ids[2]];
    return {x:w0*p0.x+w1*p1.x+w2*p2.x,z:w0*p0.y+w1*p1.y+w2*p2.y};
   }
  }
  throw new Error("UV-Raster hat eine Lücke; Querschnitt kann nicht sicher abgebildet werden.");
 };
 const stations=interactive?64:320,chordSteps=interactive?16:32,positions=[],indices=[],grid=[];
 const addVertex=(x,y,z)=>{positions.push(x,y,z);return positions.length/3-1;};
 const addQuad=(a,b,c,d)=>indices.push(a,b,d,b,c,d);
 const top=[],bottom=[];
 for(let i=0;i<=stations;i++){
  const s=i/stations,a=[],b=[],thickness=frontThicknessAt(s);
  for(let j=0;j<=chordSteps;j++){
   const u=j/chordSteps,uvU=.5*s+(1-s)*u,p=locate(s,uvU);
   const f=profile(u,thickness),cant=state.finType==="side"?p.z*Math.tan((state.cant||0)*Math.PI/180):0;
   a.push(addVertex(p.x,f.top+cant,p.z));b.push(addVertex(p.x,f.bottom+cant,p.z));
  }
  top.push(a);bottom.push(b);
 }
 for(let i=0;i<stations;i++)for(let j=0;j<chordSteps;j++){
  addQuad(top[i][j],top[i+1][j],top[i+1][j+1],top[i][j+1]);
  addQuad(bottom[i][j],bottom[i][j+1],bottom[i+1][j],bottom[i+1][j+1]);
 }
 for(let i=0;i<stations;i++){
  addQuad(top[i][0],bottom[i][0],bottom[i+1][0],top[i+1][0]);
  addQuad(top[i][chordSteps],top[i+1][chordSteps],bottom[i+1][chordSteps],bottom[i][chordSteps]);
 }
 for(let j=0;j<chordSteps;j++){
  addQuad(top[0][j],top[0][j+1],bottom[0][j+1],bottom[0][j]);
  const last=stations;addQuad(top[last][j],bottom[last][j],bottom[last][j+1],top[last][j+1]);
 }
 const stride=Math.max(1,Math.round(stations/28));
 for(let i=0;i<=stations;i+=stride)for(let j=0;j<chordSteps;j++){
  const a=top[i][j],b=top[i][j+1],c=bottom[i][j],d=bottom[i][j+1];
  grid.push(...positions.slice(a*3,a*3+3),...positions.slice(b*3,b*3+3),...positions.slice(c*3,c*3+3),...positions.slice(d*3,d*3+3));
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();
 return {geo,gridPositions:grid,components:1,method:"triangular-uv",boundaryPoints:n,triangles:triangles.length};
}
function makeFin7MultiIntervalMesh(interactive=false){
 const H=state.height,B=state.base,th=state.thickness,segments=interactive?48:720,chordSteps=interactive?12:32,shape=getOutlinePoints(),src=sourceSplines.fin7,scale=state.base/(shape.base||src.base),tipCorrection=state.tip-sourceTipWidth,shiftCorrection=state.sweep-(shape.sweep||0)*scale,span=outlineSpanY();
 const rows=Array.from({length:segments+1},(_,i)=>{const v=i/segments,hits=bezierHitsAt(shape.segments||[],span*v);const intervals=[];for(let k=0;k+1<hits.length;k+=2){let left=hits[k]*scale,right=hits[k+1]*scale;const shift=shiftCorrection*v,tip=tipCorrection*v*.5;intervals.push([left+shift-tip,right+shift+tip]);}return {v,intervals};});
 const positions=[],indices=[],grid=[];let components=0;
 const addVertex=(x,y,z)=>{positions.push(x,y,z);return positions.length/3-1;};
 const addQuad=(a,b,c,d)=>indices.push(a,b,d,b,c,d);
 const samplePolyline=(points,t)=>{const total=points[points.length-1].length;if(total<1e-8)return points[0].p;const target=t*total;let lo=1;while(lo<points.length&&points[lo].length<target)lo++;const a=points[Math.max(0,lo-1)],b=points[Math.min(points.length-1,lo)],q=(target-a.length)/Math.max(1e-9,b.length-a.length);return {x:a.p.x+(b.p.x-a.p.x)*q,z:a.p.z+(b.p.z-a.p.z)*q};};
 const makeArc=(items)=>{let length=0;const out=[{p:items[0],length:0}];for(let i=1;i<items.length;i++){length+=Math.hypot(items[i].x-items[i-1].x,items[i].z-items[i-1].z);out.push({p:items[i],length});}return out;};
 const maxIntervals=Math.max(0,...rows.map(r=>r.intervals.length));
 for(let interval=0;interval<maxIntervals;interval++){
  let run=[];
  const flush=()=>{if(run.length<2){run=[];return;}if(run[run.length-1].z>span*.95){const tipX=(run[run.length-1].left+run[run.length-1].right)*.5;run.push({z:span,left:tipX,right:tipX});}components++;
   const leftArc=makeArc(run.map(q=>({x:q.left,z:q.z}))),rightArc=makeArc(run.map(q=>({x:q.right,z:q.z})));
   const leftLength=leftArc[leftArc.length-1].length,rightLength=rightArc[rightArc.length-1].length;
   if(leftLength<1e-5||rightLength<1e-5){run=[];return;}
   const top=[],bottom=[],stations=run.length;
   for(let r=0;r<stations;r++){
    const t=r/(stations-1),le=samplePolyline(leftArc,t),te=samplePolyline(rightArc,t),z=(le.z+te.z)*.5,thickness=frontThicknessAt(t),a=[],b=[];
    for(let j=0;j<=chordSteps;j++){const u=j/chordSteps,x=le.x+(te.x-le.x)*u,zz=le.z+(te.z-le.z)*u,f=profile(u,Math.max(thickness,.1)),cant=state.finType==="side"?zz*Math.tan((state.cant||0)*Math.PI/180):0;a.push(addVertex(x,r===stations-1?0:f.top+cant,zz));b.push(addVertex(x,r===stations-1?0:f.bottom+cant,zz));}
    top.push(a);bottom.push(b);
   }
   for(let r=0;r<stations-1;r++)for(let j=0;j<chordSteps;j++){addQuad(top[r][j],top[r+1][j],top[r+1][j+1],top[r][j+1]);addQuad(bottom[r][j],bottom[r][j+1],bottom[r+1][j],bottom[r+1][j+1]);}
   for(let r=0;r<stations-1;r++){addQuad(top[r][0],bottom[r][0],bottom[r+1][0],top[r+1][0]);addQuad(top[r][chordSteps],top[r+1][chordSteps],bottom[r+1][chordSteps],bottom[r][chordSteps]);}
   for(let j=0;j<chordSteps;j++){addQuad(top[0][j],top[0][j+1],bottom[0][j+1],bottom[0][j]);const last=stations-1;addQuad(top[last][j],bottom[last][j],bottom[last][j+1],top[last][j+1]);}
   const stride=Math.max(1,Math.round(stations/28));for(let r=0;r<stations;r+=stride)for(let j=0;j<chordSteps;j++){const a=top[r][j],b=top[r][j+1],c=bottom[r][j],d=bottom[r][j+1];grid.push(...positions.slice(a*3,a*3+3),...positions.slice(b*3,b*3+3),...positions.slice(c*3,c*3+3),...positions.slice(d*3,d*3+3));}
   run=[];
  };
  for(let i=0;i<rows.length;i++){const intervalData=rows[i].intervals[interval];if(!intervalData){flush();continue;}run.push({z:span*rows[i].v,left:intervalData[0],right:intervalData[1]});}
  flush();
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();return {geo,gridPositions:grid,components};
}
function makeFin7FallbackDiagnostics(interactive=false){
 const shape=getOutlinePoints(),segs=shape?.segments||[],src=sourceSplines.fin7;
 if(segs.length<2)return null;
 const scale=state.base/(shape.base||src.base),tipCorrection=state.tip-sourceTipWidth,shiftCorrection=state.sweep-(shape.sweep||0)*scale,span=Math.max(1,shape.height||state.height),boundary=[];
 for(let si=0;si<segs.length;si++)for(let k=0;k<64;k++){if(si>0&&k===0)continue;const p=bezierPoint(segs[si],k/64),v=p[1]/span;boundary.push({x:p[0]*scale+shiftCorrection*v-tipCorrection*v*.5,z:p[1]});}
 const last=bezierPoint(segs[segs.length-1],1),lv=last[1]/span;boundary.push({x:last[0]*scale+shiftCorrection*lv-tipCorrection*lv*.5,z:last[1]});
 let tip=0;for(let i=1;i<boundary.length;i++)if(boundary[i].x>boundary[tip].x)tip=i;
 if(tip<2||tip>boundary.length-3)return null;
 const arc=path=>{let d=0;const out=[{...path[0],d:0}];for(let i=1;i<path.length;i++){d+=Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z);out.push({...path[i],d});}return {out,total:d};};
 const A=arc(boundary.slice(0,tip+1)),B=arc(boundary.slice(tip).reverse());
 const sample=(path,t)=>{const target=t*path.total;let i=1;while(i<path.out.length&&path.out[i].d<target)i++;const p=path.out[Math.min(i,path.out.length-1)],q=path.out[Math.max(0,i-1)],u=(target-q.d)/Math.max(1e-9,p.d-q.d);return {x:q.x+(p.x-q.x)*u,z:q.z+(p.z-q.z)*u};};
 const stations=interactive?36:120,blue=[],green=[],red=[],orange=[],add=(arr,a,b)=>arr.push(a.x,0,a.z,b.x,0,b.z),centers=[];
 for(let i=0;i<=stations;i++){const t=i/stations,L=sample(A,t),R=sample(B,t);centers.push({x:(L.x+R.x)/2,z:(L.z+R.z)/2});orange.push(L.x,0,L.z,R.x,0,R.z);}
 for(const path of [A,B])for(let i=1;i<path.out.length;i++)add(green,path.out[i-1],path.out[i]);
 for(let i=1;i<centers.length;i++)add(blue,centers[i-1],centers[i]);
 const every=Math.max(1,Math.round(stations/18));
 for(let i=0;i<=stations;i+=every){const p=centers[i],a=centers[Math.max(0,i-1)],b=centers[Math.min(stations,i+1)],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1,n={x:-dz/len,z:dx/len},half=12;add(red,{x:p.x-n.x*half,z:p.z-n.z*half},{x:p.x+n.x*half,z:p.z+n.z*half});}
 return {blue,green,red,orange,stations};
}
function attachFin7SamplingDiagnostics(target,diagnostics){
 if(!target||!diagnostics)return;
 const group=new THREE.Group();
 const add=(coords,color,size=1)=>{if(!coords?.length)return;const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(coords,3));const m=new THREE.LineBasicMaterial({color,transparent:true,opacity:.98,depthTest:false,depthWrite:false});const line=new THREE.LineSegments(g,m);line.renderOrder=30;line.frustumCulled=false;group.add(line);};
 add(diagnostics.green,0x55d68b);add(diagnostics.blue,0x35aaff);add(diagnostics.red,0xff554b);
 if(diagnostics.orange?.length){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(diagnostics.orange,3));const points=new THREE.Points(g,new THREE.PointsMaterial({color:0xffb347,size:7,sizeAttenuation:false,depthTest:false,depthWrite:false}));points.renderOrder=31;points.frustumCulled=false;group.add(points);}
 target.add(group);samplingDiagnosticGroup=group;syncSamplingVisibility();
}
function makeFin(interactive=false,historyRestore=false){setContourIntersectionNotice(false);setFoilBuildNotice(null);if(samplingDiagnosticGroup?.parent===scene){scene.remove(samplingDiagnosticGroup);disposeMeshTree(samplingDiagnosticGroup);if(finMesh===samplingDiagnosticGroup)finMesh=null;}samplingDiagnosticGroup=null;samplingFoilGrid=null;if(finMesh){scene.remove(finMesh);disposeMeshTree(finMesh);finMesh=null;}
 const freeSingleFin=["fin7","fin15","fin37","fin21","fin20"].includes(state.template)&&isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform",outlineShape=getOutlinePoints(),H=state.height*(freeSingleFin?outlineSpanY()/Math.max(1,outlineShape.height||state.height):1),B=state.base,T=state.tip,S=state.sweep,th=state.thickness,segments=interactive?(historyRestore?120:48):(state.setup==="twin"&&state.template==="fin25"?220:1000),chordSteps=interactive?(historyRestore?18:10):(state.setup==="twin"&&state.template==="fin25"?24:36),verts=[],indices=[];
 if(["fin7","fin15","fin37","fin21","fin20"].includes(state.template)){try{const result=makeSingleSpineFoilMesh(interactive),mat=new THREE.MeshStandardMaterial({color:0x55595b,roughness:.48,metalness:.04,side:THREE.DoubleSide});finMesh=new THREE.Mesh(result.geo,mat);finMesh.rotation.x=-Math.PI/2;const gridGeo=new THREE.BufferGeometry();gridGeo.setAttribute("position",new THREE.Float32BufferAttribute(result.gridPositions,3));const gridMat=new THREE.LineBasicMaterial({color:0xf4eadb,transparent:true,opacity:.9,depthTest:true,depthWrite:false});const foilGrid=new THREE.LineSegments(gridGeo,gridMat);samplingFoilGrid=foilGrid;foilGrid.renderOrder=3;foilGrid.frustumCulled=false;finMesh.add(foilGrid);const secGeo=new THREE.BufferGeometry();secGeo.setAttribute("position",new THREE.Float32BufferAttribute(result.sectionLines,3));const secMat=new THREE.LineBasicMaterial({color:0xff554b,transparent:true,opacity:.95,depthTest:true,depthWrite:false});const sectionOverlay=new THREE.LineSegments(secGeo,secMat);sectionOverlay.renderOrder=4;sectionOverlay.frustumCulled=false;finMesh.add(sectionOverlay);
 const diagnosticGroup=new THREE.Group();
 const addDiagnosticLines=(coords,color,opacity=1)=>{const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(coords,3));const m=new THREE.LineBasicMaterial({color,transparent:opacity<1,opacity,depthTest:false,depthWrite:false});const line=new THREE.LineSegments(g,m);line.renderOrder=20;line.frustumCulled=false;diagnosticGroup.add(line);};
 addDiagnosticLines(result.diagnosticContourPositions,0x55d68b,.98);
 addDiagnosticLines(result.diagnosticSpinePositions,0x35aaff,1);
 addDiagnosticLines(result.diagnosticNormalPositions,0xff554b,1);
 const hitGeo=new THREE.BufferGeometry();hitGeo.setAttribute("position",new THREE.Float32BufferAttribute(result.diagnosticHitPositions,3));const hitPoints=new THREE.Points(hitGeo,new THREE.PointsMaterial({color:0xffb347,size:7,sizeAttenuation:false,depthTest:false,depthWrite:false}));hitPoints.renderOrder=21;hitPoints.frustumCulled=false;diagnosticGroup.add(hitPoints);samplingDiagnosticGroup=diagnosticGroup;finMesh.add(diagnosticGroup);syncSamplingVisibility();
 setContourIntersectionNotice(false);result.geo.computeBoundingBox();const bounds=result.geo.boundingBox;finMesh.position.set(-(bounds.min.x+bounds.max.x)/2,-(bounds.min.z+bounds.max.z)/2,0);scene.add(finMesh);setGeometryStatus("Diagnose: Blau=Spine · Grün=Konturen · Rot=Querschnitte · Orange=Querschnitt-Endpunkte · "+result.stations+" Stationen","success");if(grid)grid.position.set(0,0,finMesh.position.z-15);updateFinBase();if(!interactive)fitCameraToFin();return;}catch(error){console.error("FINLAB Spine-Foil fehlgeschlagen:",error);const diagnostic=error?.diagnostics||null,contourCrossing=error?.code==="LE_TE_INTERSECTION";setContourIntersectionNotice(contourCrossing);if(diagnostic?.kind==="section-intersections"){
 const group=new THREE.Group(),addLines=(coords,color,opacity=1)=>{if(!coords?.length)return;const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(coords,3));const m=new THREE.LineBasicMaterial({color,transparent:opacity<1,opacity,depthTest:false,depthWrite:false});const line=new THREE.LineSegments(g,m);line.renderOrder=25;line.frustumCulled=false;group.add(line);};
 addLines(diagnostic.diagnosticContourPositions,0x55d68b,.98);addLines(diagnostic.diagnosticSpinePositions,0x35aaff,1);addLines(diagnostic.diagnosticNormalPositions,0xff554b,.85);addLines(diagnostic.diagnosticCrossingPositions,0xff554b,1);
 if(diagnostic.diagnosticHitPositions?.length){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(diagnostic.diagnosticHitPositions,3));const pts=new THREE.Points(g,new THREE.PointsMaterial({color:0xffb347,size:7,sizeAttenuation:false,depthTest:false,depthWrite:false}));pts.renderOrder=27;pts.frustumCulled=false;group.add(pts);}
 if(diagnostic.diagnosticCrossingPoints?.length){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(diagnostic.diagnosticCrossingPoints,3));const pts=new THREE.Points(g,new THREE.PointsMaterial({color:0xff5dca,size:12,sizeAttenuation:false,depthTest:false,depthWrite:false}));pts.renderOrder=28;pts.frustumCulled=false;group.add(pts);}
 const coords=diagnostic.diagnosticContourPositions;let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;for(let i=0;i<coords.length;i+=3){minX=Math.min(minX,coords[i]);maxX=Math.max(maxX,coords[i]);minZ=Math.min(minZ,coords[i+2]);maxZ=Math.max(maxZ,coords[i+2]);}
 group.rotation.x=-Math.PI/2;group.position.set(-(minX+maxX)/2,-(minZ+maxZ)/2,0);finMesh=group;samplingDiagnosticGroup=group;scene.add(group);syncSamplingVisibility();fitCameraToFin();setFoilBuildNotice(diagnostic);
 }else if(diagnostic&&diagnostic.kind!=="leading-trailing-intersection"){setFoilBuildNotice(diagnostic);}setGeometryStatus(diagnostic?.kind==="section-intersections"?"Spine-Foil abgebrochen: "+diagnostic.crossings+" Querschnittspaare überschneiden sich · Diagnose im 3D-Fenster":contourCrossing?"Ungültige Kontur: Leading Edge und Trailing Edge schneiden sich.":"Spine-Foil abgebrochen: "+(error?.message||error)+" · Keine Legacy-Ersatzgeometrie angezeigt","error");return;}}
 // Two foil surfaces; z is span, x is chord, y is thickness.
 for(let side=0;side<2;side++){for(let i=0;i<=segments;i++){const v=i/segments,z=H*v;const edges=outlineAt(v);/* Fin 25 physical mesh always follows the actual outline A–D–C. The virtual B anchor is retained only as metadata for the foil reference and must never widen the mesh root row. */const leading=edges[0],chord=edges[1]-edges[0];for(let j=0;j<=chordSteps;j++){const u=j/chordSteps,x=leading+u*chord;const taper=Math.pow(Math.max(0,1-v),.85);const maxT=i===segments?Math.max(frontThicknessAt(v),.1):frontThicknessAt(v);const f=profile(u,maxT);const foilY=(side===0?f.top:f.bottom);const cantShift=state.finType==="side"?z*Math.tan((state.cant||0)*Math.PI/180):0;const y=foilY+cantShift;verts.push(x,y,z);}}}
 const row=chordSteps+1,layer=(segments+1)*row;
 for(let side=0;side<2;side++){const offset=side*layer;for(let i=0;i<segments;i++)for(let j=0;j<chordSteps;j++){const a=offset+i*row+j,b=a+row,c=b+1,d=a+1;if(side===0)indices.push(a,b,d,b,c,d);else indices.push(a,d,b,b,d,c);}}
 // Close leading and trailing edges along the full span.
 // These edges taper to zero thickness; omit degenerate end triangles.
 for(let i=0;i<segments;i++){
  const a=i*row,b=a+row,c=layer+a,d=layer+b;
  const an=a+chordSteps,bn=b+chordSteps,cn=c+chordSteps,dn=d+chordSteps;
  indices.push(a,b,c,b,d,c);
  indices.push(an,cn,bn,bn,cn,dn);
 }
 // Close the root and tip perimeter. Previously both walls were missing,
 // leaving the two foil skins as an open shell and making the fin look hollow.
 const rootTop=0,rootBottom=layer,tipTop=segments*row,tipBottom=layer+segments*row;
 for(let j=0;j<chordSteps;j++){
  const r0=rootTop+j,r1=rootTop+j+1,rb0=rootBottom+j,rb1=rootBottom+j+1;
  indices.push(r0,r1,rb0,r1,rb1,rb0);
  const t0=tipTop+j,t1=tipTop+j+1,tb0=tipBottom+j,tb1=tipBottom+j+1;
  indices.push(t0,t1,tb0,t1,tb1,tb0);
 }
 // Build a surface-following inspection grid from the same sampled foil coordinates.
  const gridPositions=[],gridEveryHeight=Math.max(1,Math.round(segments/30)),gridEveryChord=Math.max(1,Math.round(chordSteps/12)),gridOffset=.22;
  for(let side=0;side<2;side++){
   const offset=side*layer,sideSign=side===0?1:-1;
   // Chordwise height-contour lines: one line at regular span intervals.
   for(let i=0;i<=segments;i+=gridEveryHeight){for(let j=0;j<chordSteps;j++){const a=offset+i*row+j,b=a+1;gridPositions.push(verts[a*3],verts[a*3+1]+sideSign*gridOffset,verts[a*3+2],verts[b*3],verts[b*3+1]+sideSign*gridOffset,verts[b*3+2]);}}
   // Spanwise foil-flow lines: follow the surface from root to tip.
   for(let j=0;j<=chordSteps;j+=gridEveryChord){for(let i=0;i<segments;i++){const a=offset+i*row+j,b=a+row;gridPositions.push(verts[a*3],verts[a*3+1]+sideSign*gridOffset,verts[a*3+2],verts[b*3],verts[b*3+1]+sideSign*gridOffset,verts[b*3+2]);}}
  }
  // Clip inspection-grid segments to the exact Fin 25 C-D bevel half-space.
  if(state.setup==="twin"&&state.template==="fin25"){
   const bevel=keelBevelGeometry(getOutlinePoints().segments,state.keelBevelCut,state.keelBevelHeight);
   const sx=state.base/(getOutlinePoints().base||sourceSplines.fin25.base),sz=state.height/(getOutlinePoints().height||sourceSplines.fin25.height);
   const Cx=bevel.C[0]*sx,Cz=0,Dx=bevel.D[0]*sx,Dz=bevel.D[1]*sz;
   const A=getOutlinePoints().segments[0][0],ax=A[0]*sx,az=A[1]*sz;
   const cross=(x,z)=>(Dx-Cx)*(z-Cz)-(Dz-Cz)*(x-Cx),keepSign=Math.sign(cross(ax,az))||-1,clipped=[];
   for(let k=0;k+5<gridPositions.length;k+=6){
    const x1=gridPositions[k],y1=gridPositions[k+1],z1=gridPositions[k+2],x2=gridPositions[k+3],y2=gridPositions[k+4],z2=gridPositions[k+5];
    const d1=cross(x1,z1)*keepSign,d2=cross(x2,z2)*keepSign,in1=d1>=-1e-7,in2=d2>=-1e-7;
    if(in1&&in2){clipped.push(x1,y1,z1,x2,y2,z2);continue;}if(!in1&&!in2)continue;
    const t=Math.max(0,Math.min(1,d1/(d1-d2))),xi=x1+(x2-x1)*t,yi=y1+(y2-y1)*t,zi=z1+(z2-z1)*t;
    if(in1)clipped.push(x1,y1,z1,xi,yi,zi);else clipped.push(xi,yi,zi,x2,y2,z2);
   }
   gridPositions.length=0;gridPositions.push(...clipped);
  }
  const foilGridGeo=new THREE.BufferGeometry();foilGridGeo.setAttribute("position",new THREE.Float32BufferAttribute(gridPositions,3));
  let geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));geo.setIndex(indices);geo.computeVertexNormals();if(state.setup==="twin"&&state.template==="fin25"&&(!interactive||historyRestore)){let cutGeo=null,cutResult=null;try{cutGeo=createFin25BevelCutter();const evaluator=new Evaluator();evaluator.useGroups=false;evaluator.useCDTClipping=true;const sourcePrepared=prepareCSGGeometry(geo);const sourceStats=meshTopologyStats(sourcePrepared);if(!sourceStats.closed||sourceStats.components!==1){sourcePrepared.dispose();throw new Error("Eingangsmesh nicht geschlossen: "+sourceStats.boundaryEdges+" offene und "+sourceStats.nonManifoldEdges+" nicht-manifold Kanten.");}const sourceBrush=new Brush(sourcePrepared),cutBrush=new Brush(cutGeo);sourceBrush.updateMatrixWorld(true);cutBrush.updateMatrixWorld(true);cutResult=evaluator.evaluate(sourceBrush,cutBrush,SUBTRACTION);sourcePrepared.dispose();const clipped=prepareCSGGeometry(cutResult.geometry);const cutStats=meshTopologyStats(clipped);geo.dispose();geo=clipped;if(cutStats.closed&&cutStats.components===1){setGeometryStatus("Fin 25: C–D-Schnitt angewendet · geschlossener Körper","success");}else{setGeometryStatus("Fin 25: 3D-Schnitt dargestellt · "+cutStats.boundaryEdges+" offene Kanten (STL noch nicht fertigungssicher)","warning");}}catch(error){console.error("FINLAB Fin-25 Schnittebene fehlgeschlagen:",error);setGeometryStatus("Finne sichtbar – C–D-Schnitt fehlgeschlagen: "+(error?.message||error),"error");}finally{if(cutGeo)cutGeo.dispose();if(cutResult?.geometry)cutResult.geometry.dispose();}}const mat=new THREE.MeshStandardMaterial({color:0x55595b,roughness:.48,metalness:.04,side:THREE.DoubleSide});finMesh=new THREE.Mesh(geo,mat);finMesh.rotation.x=-Math.PI/2;
  const foilGridMat=new THREE.LineBasicMaterial({color:0xf4eadb,transparent:true,opacity:.96,depthTest:true,depthWrite:false});
  const foilGrid=new THREE.LineSegments(foilGridGeo,foilGridMat);samplingFoilGrid=foilGrid;foilGrid.renderOrder=3;syncSamplingVisibility();foilGrid.frustumCulled=false;finMesh.add(foilGrid);geo.computeBoundingBox();const bounds=geo.boundingBox;// Local z is the fin span; after rotation it becomes world y.
 finMesh.position.set(-(bounds.min.x+bounds.max.x)/2,-(bounds.min.z+bounds.max.z)/2,0);scene.add(finMesh);if(grid)grid.position.set(0,0,finMesh.position.z-15);updateFinBase();if(!interactive)fitCameraToFin(); }

// Fin-base construction profiles. All dimensions are mm and remain independent
// from the fin outline. Reference dimensions are taken only from the supplied drawings.
function roundedRectShape(length,width,radius){
 const s=new THREE.Shape(),r=Math.max(.2,Math.min(radius,length/2,width/2));
 s.moveTo(r,0);s.lineTo(length-r,0);s.quadraticCurveTo(length,0,length,r);
 s.lineTo(length,width-r);s.quadraticCurveTo(length,width,length-r,width);
 s.lineTo(r,width);s.quadraticCurveTo(0,width,0,width-r);
 s.lineTo(0,r);s.quadraticCurveTo(0,0,r,0);return s;
}
function makeFootprintMesh(shape,thickness,xOffset,depthOffset=0,zOffset=0,bevel=.15,materialSide=THREE.FrontSide){
 // FCS1 and US Box SIDE VIEW profiles, expressed in finMesh-local axes.
 // Fin mesh axes: X=root chord, Y=foil thickness, Z=fin height (root at Z=0).
 // Required base mapping: profile X -> X, profile Y -> -Z (below root),
 // extrusion Z -> Y (across foil thickness).
 // Use an explicit matrix so the nested finMesh rotation cannot change the
 // intended mapping. Bevel is disabled at the root datum: no geometry may
 // protrude into the fin above Z=0.
 const g=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,steps:1,curveSegments:24});
 const map=new THREE.Matrix4().set(
  1,0,0,0,
  0,0,1,-thickness/2,
  0,-1,0,0,
  0,0,0,1
 );
 g.applyMatrix4(map);
 g.computeBoundingBox();
 // Rebuild normals after the coordinate transform; allow callers to request
 // DoubleSide where a profile's winding convention differs.
 g.computeVertexNormals();
 const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x9cabb0,roughness:.3,metalness:.1,side:materialSide}));
 m.position.set(xOffset,0,zOffset);return m;
}
// Futures 3/4-inch and 1/2-inch geometry intentionally disabled.
// Their selection entries remain available; the boxes will be rebuilt from
// the user's original Shapr3D files before geometry is reintroduced.

function makeFutures34OutlinePreview(){
 // Direct 1:1 import of the sketch entities in "Finbox Future 3:4“(1).shapr".
 // Shapr3D sketch plane: normal +Y, U direction +Z; sketch coordinates are metres.
 // Mapping into FINLAB side-view coordinates: sketch Y -> X (length),
 // sketch X -> -Z (profile depth). No inferred dimensions, scaling or offsets.
 const group=new THREE.Group();
 group.name="Futures-3/4in-Shapr3D-source-sketch";
 const material=new THREE.LineBasicMaterial({color:0xe17b32,depthTest:false});
 // Flip the imported profile vertically around its top datum: Shapr3D's
 // source sketch has the 17.7 mm edge at the upper datum, while the initial
 // FINLAB mapping inverted that relationship. Keep the 0 mm top edge fixed.
 const point=(sketchX,sketchY)=>new THREE.Vector3(sketchY*1000,0,(sketchX-0.0177)*1000);
 const addSegment=(a,b)=>{
  const geometry=new THREE.BufferGeometry().setFromPoints([point(a[0],a[1]),point(b[0],b[1])]);
  const line=new THREE.Line(geometry,material);
  line.renderOrder=20; group.add(line); };
 // Exact non-construction straight sketch curves from the source database.
 const segments=[
  [[0.0177,0],[0.0177,0.1135]],
  [[0.0177,0.1135],[0.0177,0.1102]],
  [[0.009100477762734375,0.11024584678586331],[0.009100477762734375,0.1135]],
  [[0.013499999999999996,0.1102],[0.013499999999999996,0.1135]],
  [[0.0177,0.1135],[0.013499999999999996,0.1135]],
  [[0.009100477762734375,0.1135],[0,0.1135]],
  [[0.0177,0],[0.0122,0]],
  [[0.0122,0],[0.0077,0.003799999999999998]],
  [[0.0077,0.003799999999999998],[0.004491111111111116,-4.336808689942018e-19]],
  [[0,0.0021000000000000003],[0.004491111111111116,-4.336808689942018e-19]],
  [[0,0.0021000000000000003],[0,0.1135]],
  [[0.012200000000000003,0],[0.0177,0]],
  [[0,0.0021000000000000003],[0,0.0037999999999999987]]
 ];
 segments.forEach(([a,b])=>addSegment(a,b));
 // Exact source circular arc: centre (11.3,110.2) mm, radius 2.2 mm.
 const cx=0.011300000000000001,cy=0.1102;
 const ax=0.009100477762734375,ay=0.1102458467858633;
 const bx=0.013499999999999996,by=0.1102;
 const start=Math.atan2(ay-cy,ax-cx),end=Math.atan2(by-cy,bx-cx);
 let delta=end-start;
 while(delta<=0) delta+=Math.PI*2;
 const arc=[];
 for(let i=0;i<=48;i++){
  const t=start+delta*i/48;
  arc.push(point(cx+0.0022*Math.cos(t),cy+0.0022*Math.sin(t)));
 }
 const arcLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc),material);
 arcLine.renderOrder=20;group.add(arcLine);
 return group;
}

function makeFutures34Solid(xOffset){
 // Build the solid from the exact boundary entities of the approved
 // Shapr3D sketch "Finbox Future 3:4“(1).shapr".
 // Sketch coordinates are metres; mapped 1:1 to millimetres:
 // FINLAB X = sketch Y, FINLAB profile depth = 17.7 - sketch X.
 // Construction/reference entities are deliberately excluded.
 const shape=new THREE.Shape();
 shape.moveTo(0,0);
 shape.lineTo(0,5.5);
 shape.lineTo(3.8,10);
 shape.lineTo(0,13.208888888888884);
 shape.lineTo(2.1,17.7);
 shape.lineTo(113.5,17.7);
 shape.lineTo(113.5,8.599522237265625);
 shape.lineTo(110.24584678586331,8.599522237265625);
 // Source arc: centre (110.2,6.4), radius 2.2 mm.
 // Trace the inward (left-hand) half of the notch from upper to lower endpoint.
 const cx=110.2,cy=6.4,r=2.2;
 const upper=Math.atan2(8.599522237265625-cy,110.24584678586331-cx);
 const lower=Math.atan2(4.2-cy,110.2-cx);
 shape.absarc(cx,cy,r,upper,lower,false);
 shape.lineTo(113.5,4.2);
 shape.lineTo(113.5,0);
 shape.closePath();
 return makeFootprintMesh(shape,7.0,xOffset,0,0,0,THREE.DoubleSide);
}

function makeFuturesHalfSolid(xOffset){
 // Exact closed contour reconstructed from the user's Shapr3D sketch.
 // Source sketch dimensions are in metres; converted 1:1 to millimetres.
 // Local profile coordinates: X = source X; depth = 12.5 - source Y.
 // This keeps the 12.5 mm edge at the fin-root datum (Z=0).
 // The 500 mm construction line (ManagedCurveType=3) is excluded.
 const shape=new THREE.Shape();
 shape.moveTo(0,0);
 shape.lineTo(113.5,0);
 shape.lineTo(113.5,4.05);
 shape.lineTo(110.2,4.05);
 // Source semicircle: centre (110.2,6.25), radius 2.2 mm.
 // It is the left-hand half-circle between depths 4.05 and 8.45 mm.
 shape.absarc(110.2,6.25,2.2,-Math.PI/2,Math.PI/2,true);
 shape.lineTo(113.5,8.45);
 shape.lineTo(113.5,12.5);
 shape.lineTo(0.7,12.5);
 shape.lineTo(0,10.31);
 shape.lineTo(2.2,6.25);
 shape.lineTo(0,4.5);
 shape.closePath();
 // Exactly 7 mm across the fin thickness; no bevel or extra rounding.
 return makeFootprintMesh(shape,7.0,xOffset,0,0,0,THREE.DoubleSide);
}

function makeFcsTab(xOffset,depthCenter){
 // FCS I male tab SIDE PROFILE from the user's Shapr3D reference.
 // Each tab: 20.0 mm root-chord length x 13.5 mm insertion depth.
 // Extrusion: 6.5 mm, centred on the fin thickness axis (-3.25..+3.25).
 // The line between the two tabs in the source sketch is a construction/reference
 // line only and is intentionally not modelled as connecting material.
 const profileLength=20.0,insertDepth=13.5,tabThickness=6.5;
 const sideProfile=new THREE.Shape();
 sideProfile.moveTo(0,0);
 sideProfile.lineTo(profileLength,0);
 sideProfile.lineTo(profileLength,insertDepth);
 sideProfile.lineTo(0,insertDepth);
 sideProfile.closePath();
 return makeFootprintMesh(sideProfile,tabThickness,xOffset,depthCenter-insertDepth/2,0,0);
}
function makeUsBoxBase(xOffset,targetLength,direction=1){
 // xOffset is the semantic LEADING EDGE. The profile grows from that edge
 // toward the TRAILING EDGE, which can be either +X or -X depending on template.
 // Only longitudinal X is scaled/mirrored; all other dimensions stay fixed.
 const sourceLength=175,L=targetLength,sx=x=>direction*(sourceLength-x)*L/sourceLength,base=new THREE.Shape();
 base.moveTo(sx(0),0);
 base.lineTo(sx(175),0);
 base.bezierCurveTo(sx(175),7,sx(173),22,sx(168),24);
 base.lineTo(sx(58),24);
 base.bezierCurveTo(sx(49),24,sx(47),13,sx(39),13);
 base.lineTo(sx(0),13);
 base.closePath();

 const leftOpening=new THREE.Path();
 leftOpening.moveTo(sx(49),5.3);
 leftOpening.lineTo(sx(60),5.3);
 leftOpening.bezierCurveTo(sx(63),5.3,sx(64),7.3,sx(62),9.2);
 leftOpening.lineTo(sx(58),13.2);
 leftOpening.bezierCurveTo(sx(56),15,sx(54),14.8,sx(52),12.4);
 leftOpening.lineTo(sx(47),7.7);
 leftOpening.bezierCurveTo(sx(46),6.2,sx(47),5.3,sx(49),5.3);
 leftOpening.closePath();
 base.holes.push(leftOpening);

 const rightOpening=new THREE.Path();
 rightOpening.moveTo(sx(148),5.3);
 rightOpening.lineTo(sx(160),5.3);
 rightOpening.bezierCurveTo(sx(163),5.3,sx(164),7.2,sx(162),9.2);
 rightOpening.lineTo(sx(159),12);
 rightOpening.lineTo(sx(148),12);
 rightOpening.bezierCurveTo(sx(146),11,sx(146),7,sx(148),5.3);
 rightOpening.closePath();
 base.holes.push(rightOpening);

 const screwHole=new THREE.Path();
 // Mirrored rear end (with screw bore) sits at the leading-edge datum.
 screwHole.absarc(sx(168),13,2.4,0,Math.PI*2,true);
 base.holes.push(screwHole);

 return makeFootprintMesh(base,9.2,xOffset,0,0,.08);
}
function rootChordSemanticEdges(){
 const shape=getOutlinePoints();
 // Imported outlines can carry explicit semantic edge samples.
 if(shape.lead?.length&&shape.trail?.length){
  return {leading:shape.lead[0][0],trailing:shape.trail[0][0]};
 }
 // Built-in coordinates: LE at the first root anchor. Fin 37 keeps its native PDF
  // direction (TE at -base); the other templates use +base.
  // Fin 25 uses the original unbeveled trailing root point B as the Root-Chord datum.
 const src=sourceSplines[state.template]||sourceSplines.fin37;
 const scale=state.base/(shape.base||src.base);
 return {leading:0,trailing:(state.template==="fin37"?-1:1)*(shape.base||src.base)*scale};
}
function updateFinBase(){
 if(!scene||!finMesh)return;
 if(finBaseGroup){
  finMesh.remove(finBaseGroup);
  finBaseGroup.traverse(o=>{
   if(o.geometry)o.geometry.dispose();
   if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}
  });
 }
 finBaseGroup=new THREE.Group();

 // Longitudinal datum: X runs from the fin's leading edge to its trailing edge.
 // The base-position control is only a manual X adjustment around its neutral
 // default (35). No Y/Z position, profile height or extrusion thickness changes.
 const rootEdges=rootChordSemanticEdges();
 const leadingX=rootEdges.leading;
 // Fin 25's C–D subtraction shortens the physical root from the original
 // A–B chord to A–C. The fin mesh is centred from its post-cut bounds in
 // makeFin(); using the old A–B midpoint here shifts the Futures base
 // toward the trailing side by half the removed root length.
 const fin25CutRoot=(state.setup==="twin"&&state.template==="fin25")
  ?keelBevelGeometry().C[0]*(Number(state.base)/(getOutlinePoints()?.base||sourceSplines.fin25.base))
  :null;
 const trailingX=Number.isFinite(fin25CutRoot)?fin25CutRoot:rootEdges.trailing;
 const rootChordX=Math.abs(trailingX-leadingX);
 const sliderValue=Math.max(0,Math.min(100,Number(state.basePosition??35)));
 const xAdjustment=rootChordX*(sliderValue-35)/100;

 // Preserve the existing vertical and lateral seating exactly.
 const rp=profile(.5,frontThicknessAt(0));
 finBaseGroup.position.set(0,(rp.top+rp.bottom)/2+Number(state.baseLateral||0),0);

 if(state.box==="futures"){
  // Position the 113.5 mm Shapr3D outline by its longitudinal centre,
  // aligned to the centre of the fin's physical root chord. The manual
  // base-position slider remains an additional chord-direction adjustment.
  const futuresOutlineLength=113.5;
  const rootMidX=(leadingX+trailingX)/2;
  const futuresStartX=rootMidX-futuresOutlineLength/2+xAdjustment;
  const futuresBox=makeFutures34Solid(futuresStartX);
  finBaseGroup.add(futuresBox);
 }else if(state.box==="futures-half"){
  // Same proven root-chord centring and axis mapping as Futures 3/4-inch.
  // Only the source-derived 1/2-inch outline differs; its extrusion is exactly 7 mm.
  const futuresOutlineLength=113.5;
  const rootMidX=(leadingX+trailingX)/2;
  const futuresStartX=rootMidX-futuresOutlineLength/2+xAdjustment;
  finBaseGroup.add(makeFuturesHalfSolid(futuresStartX));
 }else if(state.box==="fcs1"){
  // Centre the two independent 20 mm tabs using the 53 mm start-to-start spacing from the reference sketch.
  const tabLength=20,tabCenterSpacing=53;
  const assemblyLength=tabCenterSpacing+tabLength;
  const rootMidX=(leadingX+trailingX)/2;
  const assemblyStart=rootMidX-assemblyLength/2+xAdjustment;
  finBaseGroup.add(makeFcsTab(assemblyStart,0));
  finBaseGroup.add(makeFcsTab(assemblyStart+tabCenterSpacing,0));
 }else if(state.box==="usbox"){
  // Align the front/start of the male US Box base exactly with the fin's
  // leading edge. The base length remains 120% of the current root chord.
  // The manual position control remains available as an offset from this datum.
  const boxChord=state.setup==="quad"&&Number.isFinite(quadBoxBase)?quadBoxBase:Number(state.base)||rootChordX;
   const baseLength=Math.max(0,boxChord)*1.20;
  // The US Box follows the fin's semantic LE→TE direction.
  // Fin 37 uses its native PDF frame (TE at negative X); Fin 7/15 use
  // positive X. Derive the direction from the actual root-edge coordinates
  // instead of forcing one global sign.
  // The box starts exactly at the Leading Edge and extends toward the
  // Trailing Edge. The profile's x=175 endpoint is its front/start datum;
  // its screw opening remains close to that front end by construction.
  // Use the semantic LE→TE direction, not its inverse, and do not offset
  // the box origin to the screw-hole centre.
  const chordDirection=trailingX>=leadingX?1:-1;
  finBaseGroup.add(makeUsBoxBase(leadingX,baseLength,chordDirection));
 }else{
  finMesh.add(finBaseGroup);
  return;
 }

 const datum=new THREE.Mesh(new THREE.BoxGeometry(1.1,1.2,12),new THREE.MeshBasicMaterial({color:0xffa45b}));
 datum.position.set((leadingX+trailingX)/2,1.5,0);
 datum.userData.referenceOnly=true;
 finBaseGroup.add(datum);
 finMesh.add(finBaseGroup);
}
// Exact cubic Bezier segments extracted from the supplied Blending Curves PDFs.
// Coordinates are millimetres in a local frame: root chord on y=0, span on +y.
const sourceSplines={
 "fin37": {
  "height": 114.3,
  "base": 110.8251,
  "segments": [
   [
    [0, 0],
    [0, 0],
    [-6.3232, 16.063],
    [-6.3232, 35.2421]
   ],
   [
    [-6.3232, 35.2421],
    [-6.3232, 68.6343],
    [22.0112, 88.8802],
    [33.007, 96.6442]
   ],
   [
    [33.007, 96.6442],
    [34.9275, 98.1124],
    [37.8069, 100.0125],
    [36.5595, 103.7579]
   ],
   [
    [36.5595, 103.7579],
    [34.6989, 108.5455],
    [28.9271, 114.3],
    [14.8749, 114.3]
   ],
   [
    [14.8749, 114.3],
    [-5.8494, 114.3],
    [-59.0105, 98.9062],
    [-110.8251, 0]
   ]
  ]
 },
 "fin21": {
  "height": 63.5,
  "base": 211.8296439,
  "segments": [
   [[0,0],[20.794486,7.511697],[189.061029,63.5],[215.267462,63.5]],
   [[215.267462,63.5],[226.383859,63.5],[224.389256,42.994792],[211.829644,0]]
  ]
 },
 "fin20": {
  "height": 69.85,
  "base": 134.2954472,
  "segments": [
   [[0,0],[17.330914,15.086192],[90.747847,69.85],[127.491427,69.85]],
   [[127.491427,69.85],[153.223383,69.85],[148.788253,37.420197],[134.295447,0]]
  ]
 },
 "fin25": {
  "height": 126.9996,
  "base": 191.9363,
  "bevel": {"height": 12, "length": 12},
  "segments": [
   [
    [
     0,
     0
    ],
    [
     0,
     0
    ],
    [
     106.8327,
     126.9996
    ],
    [
     217.5511,
     126.9996
    ]
   ],
   [
    [
     217.5511,
     126.9996
    ],
    [
     246.9364,
     126.9997
    ],
    [
     262.0108,
     115.7858
    ],
    [
     262.011,
     109.8425
    ]
   ],
   [
    [
     262.011,
     109.8425
    ],
    [
     260.5,
     91
    ],
    [
     193,
     39
    ],
    [
     191.9363,
     0
    ]
   ]
  ]
 },
 "fin15": {
  "height": 254,
  "base": 180.8438,
  "segments": [
   [
    [
     0,
     0
    ],
    [
     33.5407,
     58.7026
    ],
    [
     114.874,
     254
    ],
    [
     219.4356,
     254
    ]
   ],
   [
    [
     219.4356,
     254
    ],
    [
     239.3351,
     254
    ],
    [
     268.9532,
     246.0459
    ],
    [
     268.9532,
     228.7651
    ]
   ],
   [
    [
     268.9532,
     228.7651    ],
    [
     268.9532,
     219.2556
    ],
    [
     180.1654,
     147.773
    ],
    [
     169.6639,
     76.5161
    ]
   ],
   [
    [
     169.6639,
     76.5161
    ],
    [
     163.05,
     31.6445
    ],
    [
     180.8438,
     0
    ],
    [
     180.8438,
     0
    ]
   ]
  ]
 },
 "fin7": {
  "height": 254,
  "base": 183.8071,
  "segments": [
   [
    [
     0,
     0
    ],
    [
     103.9756,
     229.713
    ],
    [
     219.1544,
     254
    ],
    [
     256.8268,
     254
    ]
   ],
   [
    [
     256.8268,
     254
    ],
    [
     270.698,
     254
    ],
    [
     283.0886,
     251.4081
    ],
    [
     283.0886,
     239.0645
    ]
   ],
   [
    [
     283.0886,
     239.0645
    ],
    [
     283.0886,
     237.7405
    ],
    [
     282.7284,
     236.3978
    ],
    [
     281.9724,
     235.5173
    ]
   ],
   [
    [
     281.9724,
     235.5173
    ],
    [
     269.1296,
     220.4639
    ],
    [
     150.9003,
     172.6868
    ],
    [
     183.8071,
     0
    ]
   ]
  ]
 }
};
// Canonical source data: leading-edge root=(0,0), trailing-edge root=(base,0).
// Fin 37 remains in its native PDF coordinate orientation; no rotation, reflection or shear.
function migrateOutlineToCanonical(points,template){
 if(!points?.segments?.length||template==="custom")return points;
 const marker=points.coordinateConvention||"";
 const expectedMarker=template==="fin37"?"fin37-native-pdf-leading-edge-origin-v13":template==="fin25"?"fin25-rootchord-cutplane-v22":template==="fin21"?"fin21-pdf-leading-edge-origin-positive-x-v1":template==="fin20"?"fin20-pdf-leading-edge-origin-positive-x-v1":"leading-edge-origin-positive-x-v7";
 if(marker===expectedMarker)return points;
 const src=sourceSplines[template];
 if(!src)return points;
 if(template==="fin25"){
  // Rebuild legacy Fin 25 geometry using the original Root Chord A→B and independent Bevel Cut B→C.
  const keel=keelBevelGeometry(src.segments,state.keelBevelCut,state.keelBevelHeight);
   points.segments=keel.segments;
   points.height=src.height;points.base=keel.rootChord??src.base;points.rootChordAnchor={x:points.base,y:0};points.tip=0;points.sweep=0;
 }else{
  const oldMarkers=["source-order-native-v4","leading-edge-origin-positive-x-v5","leading-edge-origin-positive-x-v6","leading-edge-origin-positive-x-v7"];
  if(oldMarkers.includes(marker)){
   points.segments=src.segments.map(seg=>seg.map(p=>[...p]));
   points.height=src.height;points.tip=0;points.sweep=0;
  }
 }
 points.coordinateConvention=expectedMarker;
 return points;
}
function trimBezierAtY(seg,targetY){
 let lo=0,hi=1;const ascending=seg[3][1]>=seg[0][1];
 for(let i=0;i<52;i++){const t=(lo+hi)/2,y=bezierPoint(seg,t)[1];if((y<targetY)===ascending)lo=t;else hi=t;}
 const t=(lo+hi)/2,lerp=(a,b)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 const p01=lerp(seg[0],seg[1]),p12=lerp(seg[1],seg[2]),p23=lerp(seg[2],seg[3]);
 const p012=lerp(p01,p12),p123=lerp(p12,p23),p=lerp(p012,p123);
 return [[...seg[0]],[...p01],[...p012],[...p]];
}
function keelBevelGeometry(sourceSegments=getOutlinePoints().segments,cut=state.keelBevelCut??0,height=state.keelBevelHeight??12){
 const segs=sourceSegments.map(seg=>seg.map(p=>[...p]));
 // Derive the root and the upper cut point from the complete current contour.
 // Adding an anchor may split any cubic into multiple segments, so no segment
 // index is treated as a permanent Fin-25 landmark.
 const A=segs[0]?.[0],B=segs[segs.length-1]?.[3];
 if(!A||!B)throw new Error("Fin 25: Kontur-Endpunkte fehlen.");
 const rootChord=B[0]-A[0],bevelCut=Math.max(0,Math.min(Math.max(0,rootChord-1),Number(cut)||0));
 const maxY=Math.max(...segs.flatMap(seg=>seg.map(p=>p[1])));
 const targetY=Math.min(maxY,Math.max(0,B[1]+Math.max(0,Math.min(50,Number(height)||0))));
 const hits=bezierHitsAt(segs,targetY);
 if(!hits.length)throw new Error("Fin 25: Kein Schnittpunkt der Kontur bei der eingestellten Schnitthöhe.");
 const D=[Math.max(...hits),targetY],C=[B[0]-bevelCut,0];
 return {segments:segs,rootChord,C,D,angle:Math.atan2(Math.abs(D[1]-C[1]),Math.abs(D[0]-C[0]))*180/Math.PI};
}
function syncKeelBevelParametersFromOutline(){
 if(state.setup!=="twin"||state.template!=="fin25")return;
 // C–D is a derived cutting plane, not an editable contour segment.
 // Never infer its parameters from a hard-coded segment index: freeform edits
 // can split or add any number of Bézier segments.
 syncKeelBevelControls();
}
function syncKeelBevelControls(){
 const visible=state.setup==="twin"&&state.template==="fin25";const card=$("keel-bevel-controls");if(card)card.hidden=!visible;const maxCut=Math.max(0,Math.min(200,(Number(state.base)||sourceSplines.fin25.base)-1));if($("keel-bevel-cut"))$("keel-bevel-cut").max=String(maxCut);if($("keel-bevel-cut-value"))$("keel-bevel-cut-value").max=String(maxCut);
 for(const [key,id] of [["keelBevelCut","keel-bevel-cut"],["keelBevelHeight","keel-bevel-height"]]){const value=Number(state[key]??(key==="keelBevelCut"?0:12));if($(id))$(id).value=fmtNum(value);if($(id+"-value"))$(id+"-value").value=fmtLength(value);if($(id+"-out"))$(id+"-out").textContent=fmtLength(value)+" "+unitLabel();}
 if($("keel-bevel-angle"))$("keel-bevel-angle").textContent=fmtNum(keelBevelGeometry().angle)+"°";
}
function applyKeelBevelValue(key,value){if(state.setup!=="twin"||state.template!=="fin25")return;const cut=key==="keelBevelCut",min=0,max=cut?Math.max(0,Math.min(200,(Number(state.base)||sourceSplines.fin25.base)-1)):50;let n=Number(value);if(!Number.isFinite(n))return;n=Math.max(min,Math.min(max,n));state[key]=n;const id=cut?"keel-bevel-cut":"keel-bevel-height";$(id).value=fmtNum(n);$(id+"-value").value=fmtLength(n);$(id+"-out").textContent=fmtLength(n)+" "+unitLabel();syncKeelBevelControls();update({interactive:true});}
function defaultOutline(){
 const s=sourceSplines[state.template]||sourceSplines.fin37;
 const keel=state.template==="fin25"?keelBevelGeometry(s.segments):null;
 let segments=keel?keel.segments:s.segments.map(seg=>seg.map(([x,y])=>[x,y]));
 const sidebiteTemplate=state.setup==="sidebites"&&["fin37","fin21","fin20"].includes(state.template);
 const sidebiteScale=sidebiteTemplate&&state.template==="fin37"?95/sourceSplines.fin37.base:1,sidebiteHeight=sidebiteTemplate?sourceSplines[state.template].height*sidebiteScale:s.height;
 if(sidebiteTemplate&&state.template==="fin37")segments=segments.map(seg=>seg.map(([x,y])=>[x*sidebiteScale,y*sidebiteScale]));
 const tipHits=bezierHitsAt(segments,sidebiteTemplate?sidebiteHeight-1e-5:s.height-1e-5),tip=tipHits.length>1?tipHits[tipHits.length-1]-tipHits[0]:0;
 const rootChord=sidebiteTemplate?(state.template==="fin37"?95:s.base):(keel?.rootChord||s.base);
 return {segments,height:sidebiteHeight,base:rootChord,rootChordAnchor:state.template==="fin25"?{x:rootChord,y:0}:null,tip,sweep:0,lead:[],trail:[],coordinateConvention:state.template==="fin37"?"fin37-native-pdf-leading-edge-origin-v13":state.template==="fin25"?"fin25-rootchord-cutplane-v22":state.template==="fin21"?"fin21-pdf-leading-edge-origin-positive-x-v1":state.template==="fin20"?"fin20-pdf-leading-edge-origin-positive-x-v1":"leading-edge-origin-positive-x-v7"};
}
function ensureFin37NativeOrientation(){
 if(state.template!=="fin37")return false;
 const shape=getOutlinePoints(),segs=shape?.segments;
 if(!segs?.length)return false;
 const first=segs[0][0],last=segs[segs.length-1][3],tol=1e-3;
 // Canonical Fin 37 datum from the source PDF:
 // LE root=(0,0), TE root=(-base,0), span points into +Y.
 // Validate after restore and on every setup update.
 const rootAnchors=Math.abs(first[0])<=tol&&Math.abs(first[1])<=tol&&Math.abs(last[1])<=tol;
 const spanUp=segs.flat().every(p=>p[1]>=-tol);
 const chordDirection=last[0]<-tol;
 const canonicalMarker=shape.coordinateConvention==="fin37-native-pdf-leading-edge-origin-v13";
 if(!rootAnchors||!spanUp||!chordDirection||!canonicalMarker){
  outlinePoints=defaultOutline();
  sourceTipWidth=0;
  return true;
 }
 return false;
}
function bezierPoint(seg,t){
 const u=1-t,a=seg[0],b=seg[1],c=seg[2],d=seg[3];
 return [u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*d[0],
         u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*d[1]];
}
function bezierHitsAt(segs,y){
 // Solve each cubic on monotonic y-intervals. Uniform sampling can miss tangent contacts.
 const hits=[],add=x=>{if(Number.isFinite(x))hits.push(x);};
 for(const seg of segs||[]){
  const y0=seg[0][1],y1=seg[1][1],y2=seg[2][1],y3=seg[3][1];
  const a=-y0+3*y1-3*y2+y3,b=3*y0-6*y1+3*y2,c=-3*y0+3*y1;
  const A=3*a,B=2*b,C=c,cuts=[0,1];
  if(Math.abs(A)<1e-12){if(Math.abs(B)>1e-12){const t=-C/B;if(t>1e-9&&t<1-1e-9)cuts.push(t);}}
  else{const disc=B*B-4*A*C;if(disc>=0){const root=Math.sqrt(disc),t1=(-B-root)/(2*A),t2=(-B+root)/(2*A);if(t1>1e-9&&t1<1-1e-9)cuts.push(t1);if(t2>1e-9&&t2<1-1e-9)cuts.push(t2);}}
  cuts.sort((x,z)=>x-z);
  for(let n=0;n<cuts.length-1;n++){
   let lo=cuts[n],hi=cuts[n+1];const p0=bezierPoint(seg,lo),p1=bezierPoint(seg,hi),d0=p0[1]-y,d1=p1[1]-y,eps=1e-8;
   if(Math.abs(d0)<eps)add(p0[0]);if(Math.abs(d1)<eps)add(p1[0]);
   if(d0*d1>=0||Math.abs(d0)<eps||Math.abs(d1)<eps)continue;
   const ascending=d1>d0;
   for(let q=0;q<52;q++){const mid=(lo+hi)/2,ym=bezierPoint(seg,mid)[1];if((ym<y)===ascending)lo=mid;else hi=mid;}
   add(bezierPoint(seg,(lo+hi)/2)[0]);
  }
 }
 hits.sort((x,z)=>x-z);
 return hits.filter((v,i,arr)=>i===0||Math.abs(v-arr[i-1])>1e-5);
}
function rawSplineIntersections(y){return bezierHitsAt(getOutlinePoints().segments||[],y);}
function outlineSpanY(){
 const segs=getOutlinePoints().segments||[];let maxY=0;
 for(const seg of segs){
  const y0=seg[0][1],y1=seg[1][1],y2=seg[2][1],y3=seg[3][1];
  const a=-y0+3*y1-3*y2+y3,b=3*y0-6*y1+3*y2,c=-3*y0+3*y1;
  const A=3*a,B=2*b,C=c,ts=[0,1];
  if(Math.abs(A)<1e-12){if(Math.abs(B)>1e-12){const t=-C/B;if(t>0&&t<1)ts.push(t);}}
  else{const d=B*B-4*A*C;if(d>=0){const q=Math.sqrt(d),t1=(-B-q)/(2*A),t2=(-B+q)/(2*A);if(t1>0&&t1<1)ts.push(t1);if(t2>0&&t2<1)ts.push(t2);}}
  for(const t of ts)maxY=Math.max(maxY,bezierPoint(seg,t)[1]);
 }
 return Math.max(1,maxY);
}
function splineIntersections(y){
 const shape=getOutlinePoints(),freeSingleFin=["fin7","fin15","fin37","fin21","fin20"].includes(state.template)&&isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform";
 const span=freeSingleFin?outlineSpanY():shape.height;
 return bezierHitsAt(shape.segments||[],y*span/state.height);
}
function getOutlinePoints(){
 if(!outlinePoints)outlinePoints=defaultOutline();
 if(outlinePoints.segments&&!(outlinePoints.lead?.length&&outlinePoints.trail?.length))migrateOutlineToCanonical(outlinePoints,state.template);
 return outlinePoints;
}
function outlineAt(v){
 const p=getOutlinePoints(),t=Math.max(0,Math.min(1,v));
 const freeSingleFin=["fin7","fin15","fin37","fin21","fin20"].includes(state.template)&&isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform";
 // Built-in Bezier outlines are the canonical source in both editing modes.
 // Legacy sampled imports remain supported when no canonical segment data exists.
 if(!p.segments?.length&&!freeSingleFin&&p.lead?.length&&p.trail?.length){
  const y=t*state.height,sample=edge=>{let i=edge.findIndex(q=>q[1]>=y);if(i===0)return edge[0][0];if(i<0)return edge[edge.length-1][0];const a=edge[i-1],b=edge[i],d=b[1]-a[1];return d?a[0]+(b[0]-a[0])*(y-a[1])/d:a[0];};
  const rootWidth=Math.max(1e-6,p.base||(p.trail[0][0]-p.lead[0][0])),scale=state.base/rootWidth,offset=state.sweep*t,rootX=p.lead[0][0];
  return [(sample(p.lead)-rootX)*scale+rootX+offset,(sample(p.trail)-rootX)*scale+rootX+offset];
 }
 const shape=p,src=sourceSplines[state.template]||sourceSplines.fin37,nativeHeight=Math.max(1,shape.height||src.height);
 const nativeY=Math.min(t*nativeHeight,nativeHeight-1e-4),hits=bezierHitsAt(shape.segments||[],nativeY);
 if(!hits.length)return [0,0];
 const tipCorrection=state.tip-sourceTipWidth;
 const transformed=hits.map(x=>({x,side:x>=(shape.segments[0][0][0]+shape.segments[shape.segments.length-1][3][0])*.5?1:-1}));
 if(transformed.length===1){
  const q=transformFinOutlinePoint([transformed[0].x,nativeY],{shape,source:src,state,side:0,tipCorrection});
  return [q.x-tipCorrection*t*.5,q.x+tipCorrection*t*.5];
 }
 const left=transformed[0],right=transformed[transformed.length-1];
 const a=transformFinOutlinePoint([left.x,nativeY],{shape,source:src,state,side:left.side,tipCorrection});
 const b=transformFinOutlinePoint([right.x,nativeY],{shape,source:src,state,side:right.side,tipCorrection});
 // Preserve Fin 37's native PDF direction while using the identical transform as Freehand.
 return state.template==="fin37"?[b.x,a.x]:[a.x,b.x];
}
function sweepOffset(y,s){return state.sweep*(y/s.height);}
function pointSlope(points,k){return 0;}
function edgeX(points,y){return 0;}
function outline(){const p=[],n=2500;for(let i=0;i<=n;i++){const v=i/n;p.push([outlineAt(v)[0],state.height*v]);}for(let i=n;i>=0;i--){const v=i/n;p.push([outlineAt(v)[1],state.height*v]);}return p;}
function outlineSideSign(p){const hits=rawSplineIntersections(p[1]);if(hits.length<2)return 1;return p[0]>=(hits[0]+hits[hits.length-1])/2?1:-1;}
function outlineDisplayPoint(p,sign=outlineSideSign(p)){const shape=getOutlinePoints(),src=sourceSplines[state.template]||sourceSplines.fin37,q=transformFinOutlinePoint(p,{shape,source:src,state,side:sign,tipCorrection:state.tip-sourceTipWidth});return [q.x,q.z];}
function outlineViewMap(){
 const shape=getOutlinePoints(),segs=shape.segments,src=sourceSplines[state.template]||sourceSplines.fin37;
 const displayPoint=p=>outlineDisplayPoint(p);
 const pts=[];segs.forEach(seg=>{for(let i=0;i<=80;i++)pts.push(displayPoint(bezierPoint(seg,i/80)));});
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
 const freeSingleFin=["fin7","fin15","fin37","fin21","fin20"].includes(state.template)&&isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform";
 let minX,minY,scale,ox,oy,maxX,maxY;
 if(freeSingleFin&&outlineFixedViewTransform){
  ({minX,minY,maxX,maxY,scale,ox,oy}=outlineFixedViewTransform);
 }else{
  const rawMinX=Math.min(...xs),rawMaxX=Math.max(...xs),rawMinY=Math.min(0,...ys),rawMaxY=Math.max(state.height,...ys);
  if(freeSingleFin){
   const padX=Math.max(24,(rawMaxX-rawMinX)*.18),padY=Math.max(24,state.height*.18);
   minX=rawMinX-padX;maxX=rawMaxX+padX;minY=rawMinY-padY;maxY=rawMaxY+padY;
  }else{minX=rawMinX;maxX=rawMaxX;minY=rawMinY;maxY=rawMaxY;}
  scale=Math.min(290/Math.max(1,maxX-minX),330/Math.max(1,maxY-minY));
  ox=(320-(maxX-minX)*scale)/2;oy=(360-(maxY-minY)*scale)/2;
  if(freeSingleFin)outlineFixedViewTransform={minX,minY,maxX,maxY,scale,ox,oy};
 }
 const toScreen=([x,y])=>[ox+(x-minX)*scale,360-oy-(y-minY)*scale];
 const displayToSvg=[scale,0,0,-scale,ox-minX*scale,360-oy+minY*scale];
 // Freeze model mapping at map creation. state dimensions are synchronized
 // during dragging; reading live values here caused pointer/tangent drift.
 const mapState={height:state.height,base:state.base,tip:state.tip,sweep:state.sweep};
 // Snapshot the outline reference dimensions too. During a freeform drag,
 // syncOutlineParametersAfterEdit updates shape.height/base on every frame.
 // Using that live object in the inverse transform makes the coordinate map
 // move underneath the pointer, especially when a handle crosses the tip.
 const mapShape=cloneData(shape);
 const sweepCorrection=mapState.sweep-(mapShape.sweep||0);
 return {scale,minX,minY,ox,oy,displayToSvg,toDisplay:displayPoint,toSvgDisplay:toScreen,toSvg:(p,si,cp)=>toScreen(displayPoint(p)),toModel:([x,y],si,cp,sideOverride)=>{const shown=[(x-ox)/scale+minX,(360-y-oy)/scale+minY],raw=segs[si][cp],sign=Number.isFinite(sideOverride)?sideOverride:outlineSideSign(raw);return inverseFinOutlinePoint(shown,{shape:mapShape,state:mapState,side:sign,tipCorrection:mapState.tip-sourceTipWidth,sweepCorrection});}};
}
function bezierOutlinePath(map){
 const segs=getOutlinePoints().segments;if(!segs?.length)return "";
 const fmt=p=>p[0].toFixed(2)+","+p[1].toFixed(2),first=map.toSvg(segs[0][0],0,0);let d="M"+fmt(first);
 for(let si=0;si<segs.length;si++){const seg=segs[si],q=seg.slice(1).map((p,i)=>map.toSvg(p,si,i+1));d+=" C"+q.map(fmt).join(" ");}
 return d+" Z";
}
function bezierAnchor(segIndex,cpIndex){
 const seg=getOutlinePoints().segments[segIndex];
 return cpIndex===1?seg[0]:seg[3];
}
function syncBezierJoin(segIndex,cpIndex,point){
 const segs=getOutlinePoints().segments,seg=segs[segIndex];
 if(!seg)return;
 const old=seg[cpIndex],dx=point[0]-old[0],dy=point[1]-old[1];
 seg[cpIndex]=[point[0],point[1]];
 // A shared anchor belongs to both adjacent Bezier segments. Translate only
 // its two tangent handles with it; unrelated anchors remain untouched.
 if(cpIndex===0){
  seg[1]=[seg[1][0]+dx,seg[1][1]+dy];
  if(segIndex>0){
   const prev=segs[segIndex-1];prev[3]=seg[0];prev[2]=[prev[2][0]+dx,prev[2][1]+dy];
  }
 }else if(cpIndex===3){
  seg[2]=[seg[2][0]+dx,seg[2][1]+dy];
  if(segIndex<segs.length-1){
   const next=segs[segIndex+1];next[0]=seg[3];next[1]=[next[1][0]+dx,next[1][1]+dy];
  }
 }
}
function representativeDefinitions(){
 const h=Math.max(1,state.height),at=t=>{const pair=outlineAt(t);return [pair[0],pair[1],h*t];};
 const base=at(.015),rake=at(.65),tip=at(.9),top=at(.985);
 return [
  {id:"height",label:"Höhe",point:[(top[0]+top[1])/2,h]},
  {id:"base",label:"Root Chord",point:[base[1],base[2]]},
  {id:"sweep",label:"Rake",point:[rake[0],rake[2]]},
  {id:"tip",label:"Tip Chord",point:[tip[1],tip[2]]}
 ];
}
function drawRepresentativeHandles(map=outlineViewMap()){
 const group=$("representative-handles");if(!group)return;group.replaceChildren();const ns="http://www.w3.org/2000/svg";
 representativeDefinitions().forEach(def=>{const q=map.toSvgDisplay(def.point),hit=document.createElementNS(ns,"circle"),dot=document.createElementNS(ns,"circle");
  hit.setAttribute("class","representative-hit");hit.setAttribute("cx",q[0]);hit.setAttribute("cy",q[1]);hit.setAttribute("r","16");hit.setAttribute("data-representative",def.id);hit.setAttribute("tabindex","0");hit.setAttribute("role","slider");hit.setAttribute("aria-label",def.label+" anpassen");
  dot.setAttribute("class","representative-point representative-"+def.id);dot.setAttribute("cx",q[0]);dot.setAttribute("cy",q[1]);dot.setAttribute("r","6.5");dot.setAttribute("pointer-events","none");group.append(hit,dot);
 });
}
function displayPointFromSvg(map,x,y){return [(x-map.ox)/map.scale+map.minX,(360-y-map.oy)/map.scale+map.minY];}
function bindRepresentativeEditor(svg){
 let drag=null,frame=0,pending=null;
 const pointFromClient=(x,y)=>{const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(svg.getScreenCTM().inverse());};
 svg.addEventListener("pointerdown",e=>{const hit=e.target.closest?.("[data-representative]");if(!hit)return;e.preventDefault();e.stopImmediatePropagation();
  const map=outlineViewMap(),p=pointFromClient(e.clientX,e.clientY),display=displayPointFromSvg(map,p.x,p.y),id=hit.dataset.representative,t=id==="base"?.015:id==="sweep"?.65:id==="tip"?.9:.985,pair=outlineAt(t);
  drag={id,pointerId:e.pointerId,map,pointerStart:display,startHeight:state.height,startBase:state.base,startTip:state.tip,startSweep:state.sweep,direction:Math.sign(pair[1]-pair[0])||1};svg.setPointerCapture(e.pointerId);
 });
 svg.addEventListener("pointermove",e=>{if(!drag||drag.pointerId!==e.pointerId)return;pending={x:e.clientX,y:e.clientY,pointerId:e.pointerId};if(frame)return;
  frame=requestAnimationFrame(()=>{frame=0;const job=pending;if(!job||!drag||drag.pointerId!==job.pointerId)return;const p=pointFromClient(job.x,job.y),d=displayPointFromSvg(drag.map,p.x,p.y),dx=d[0]-drag.pointerStart[0],dy=d[1]-drag.pointerStart[1];
   if(drag.id==="height")state.height=Math.max(1,Math.min(600,drag.startHeight+dy));
   if(drag.id==="base")state.base=Math.max(55,Math.min(240,drag.startBase+dx*drag.direction));
   if(drag.id==="tip")state.tip=Math.max(0,Math.min(110,drag.startTip+2*dx*drag.direction));
   if(drag.id==="sweep")state.sweep=Math.max(-100,Math.min(100,drag.startSweep+dx/.65));
   update({interactive:true});
  });
 });
 const finish=e=>{if(!drag||drag.pointerId!==e.pointerId)return;drag=null;update();finishFinlabHistoryAction();};
 svg.addEventListener("pointerup",finish);svg.addEventListener("pointercancel",finish);
}
function isOutlineFreeformSupported(){const segments=getOutlinePoints()?.segments;return Array.isArray(segments)&&segments.length>0;}
function drawOutlineHandles(refreshFields=true){
 const group=$("outline-handles"),tg=$("tangent-handles");if(!group||!tg)return;
 if(!isOutlineFreeformSupported()){group.replaceChildren();tg.replaceChildren();$("representative-handles")?.replaceChildren();return;}
 if(userPrefs.outlineEditMode!=="freeform"){group.replaceChildren();tg.replaceChildren();$("representative-handles")?.replaceChildren();if(refreshFields)updateTangentFields();return;}
 const segs=getOutlinePoints().segments,map=outlineViewMap(),els=[],lines=[],anchorHits=[],tangentHits=[];
 if(!Array.isArray(segs)){group.replaceChildren();tg.replaceChildren();selectedPoint=null;updateTangentFields();return;}
 segs.forEach((seg,si)=>{
  seg.forEach((p,pi)=>{
   if(pi===0&&si>0)return;
   if(state.template==="fin25"&&si===segs.length-1&&pi===3)return;
   const anchor=pi===0||pi===3;
   const [x,y]=map.toSvg(p,si,pi),active=selectedPoint?.seg===si&&selectedPoint?.cp===pi;
   const hit='<circle class="handle-hit" data-seg="'+si+'" data-cp="'+pi+'" cx="'+x.toFixed(2)+'" cy="'+y.toFixed(2)+'" r="14" tabindex="0" role="button" aria-label="'+(anchor?"Ankerpunkt":"Tangentenpunkt")+' '+(si+1)+'"/>';
   (anchor?anchorHits:tangentHits).push(hit);
   els.push('<circle class="'+(anchor?'outline-handle':'tangent-handle')+(active?' selected':'')+'" data-seg="'+si+'" data-cp="'+pi+'" cx="'+x.toFixed(2)+'" cy="'+y.toFixed(2)+'" r="'+(anchor?(active?7:5):(active?6:4))+'"/>');
  });
 });
 // One visible tangent axis per linked anchor; independent handles get separate guides.
 const line=(a,b)=>{const p=map.toSvg(a),q=map.toSvg(b);lines.push('<line class="tangent-line" x1="'+p[0]+'" y1="'+p[1]+'" x2="'+q[0]+'" y2="'+q[1]+'"/>');};
 line(segs[0][0],segs[0][1]);
 for(let si=1;si<segs.length;si++){const prev=segs[si-1],cur=segs[si],anchor=cur[0];if(getOutlinePoints().unlinkedAnchors?.includes(si-1)){line(prev[3],prev[2]);line(anchor,cur[1]);}else line(prev[2],cur[1]);}
 const last=segs[segs.length-1];line(last[3],last[2]);
 group.innerHTML=anchorHits.join("")+els.filter(s=>s.includes("outline-handle")).join("");
 tg.innerHTML=lines.join("")+tangentHits.join("")+els.filter(s=>s.includes("tangent-handle")).join("");
 $("representative-handles")?.replaceChildren();if(refreshFields)updateTangentFields();
}
function applyTangentFields(interactive=false){
 if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return;
 const sel=selectedPoint; if(!sel||sel.cp===0||sel.cp===3)return;
 const segs=getOutlinePoints().segments,seg=segs?.[sel.seg];
 if(!seg)return;
 const anchor=bezierAnchor(sel.seg,sel.cp);
 const length=Math.max(0,Number($("tangent-length")?.value)||0);
 const angle=(Number($("tangent-angle")?.value)||0)*Math.PI/180;
 seg[sel.cp]=[anchor[0]+length*Math.cos(angle),anchor[1]+length*Math.sin(angle)];
 syncCoupledTangent(sel.seg,sel.cp);
 markQuadRearEdited();
 syncKeelBevelParametersFromOutline();
 update({interactive});
 if(!interactive)finishFinlabHistoryAction();
}
function updateTangentFields(){
 const formWrap=$("tangent-controls"),profileWrap=$("profile-tangent-controls");
 if(formWrap){
  const sel=selectedPoint;
  if(!sel||sel.cp===0||sel.cp===3){
   const anchorIndex=sel?outlineAnchorIndex(sel):-1,outlineSegments=getOutlinePoints().segments||[],valid=anchorIndex>=0&&anchorIndex<outlineSegments.length-1,unlinked=valid&&getOutlinePoints().unlinkedAnchors?.includes(anchorIndex);
   $("outline-delete-point").disabled=!valid;$("fullscreen-outline-delete")?.toggleAttribute("disabled",!valid);
   formWrap.innerHTML=valid?'<div class="tangent-coupling-row"><span>Übergang am Ankerpunkt</span><button id="toggle-tangent-coupling" class="secondary" type="button">' +(unlinked?"Tangenten koppeln":"Tangenten entkoppeln")+'</button></div><small>'+(unlinked?"Beide Tangenten sind unabhängig.":"Beide Tangenten liegen auf einer gemeinsamen Linie.")+'</small>':'<small>Wähle einen inneren Ankerpunkt, um die Tangenten zu koppeln oder zu entkoppeln.</small>';
  }else{
   $("outline-delete-point").disabled=true;$("fullscreen-outline-delete")?.setAttribute("disabled","");
   const segs=getOutlinePoints().segments,seg=segs[sel.seg],anchor=bezierAnchor(sel.seg,sel.cp),p=seg[sel.cp],dx=p[0]-anchor[0],dy=p[1]-anchor[1];
   formWrap.innerHTML='<div class="tangent-fields"><label>Länge <input id="tangent-length" type="number" min="0" step="0.1" value="'+fmtNum(Math.hypot(dx,dy))+'"> mm</label><label>Winkel <input id="tangent-angle" type="number" step="0.1" value="'+fmtNum(Math.atan2(dy,dx)*180/Math.PI)+'"> °</label></div>';
   $("tangent-length").addEventListener("input",()=>applyTangentFields(true));
   $("tangent-angle").addEventListener("input",()=>applyTangentFields(true));
   $("tangent-length").addEventListener("change",applyTangentFields);
   $("tangent-angle").addEventListener("change",applyTangentFields);
  }
 }
 if(!profileWrap)return;
 const active=activeEditorPoint,sel=active&&["front","foil"].includes(active.kind)?active:null;
 if(!sel||sel.cp===0||sel.cp===3){
  profileWrap.innerHTML='<small>Wähle in einer der beiden Profilkurven einen kleinen Tangentengriff aus, um Länge und Winkel einzustellen.</small>';
  return;
 }
 const segs=sel.kind==="front"?getFrontSpline():foilSpline,seg=segs[sel.seg];
 if(!seg){profileWrap.textContent="Kein gültiger Griff ausgewählt.";return;}
 const anchor=seg[sel.cp===1?0:3],p=seg[sel.cp],sx=sel.kind==="foil"?state.base:1,sy=sel.kind==="foil"?state.thickness*foilUpperFactor():1;
 const dx=(p[0]-anchor[0])*sx,dy=(p[1]-anchor[1])*sy;
 profileWrap.innerHTML='<div class="tangent-fields"><label>Länge <input id="profile-tangent-length" type="number" min="0" step="0.1" value="'+fmtNum(Math.hypot(dx,dy))+'"> mm</label><label>Winkel <input id="profile-tangent-angle" type="number" step="0.1" value="'+fmtNum(Math.atan2(dy,dx)*180/Math.PI)+'"> °</label></div><small class="profile-selection-label">'+(sel.kind==="front"?"Dickenverlauf":"Foil-Querschnitt")+" · "+(sel.cp===1?"Griff am Anfang":"Griff am Ende")+'</small>';
 $("profile-tangent-length").addEventListener("input",()=>applyProfileTangentFields(true));
 $("profile-tangent-angle").addEventListener("input",()=>applyProfileTangentFields(true));
 $("profile-tangent-length").addEventListener("change",()=>applyProfileTangentFields(false));
 $("profile-tangent-angle").addEventListener("change",()=>applyProfileTangentFields(false));
}
function applyProfileTangentFields(interactive=false){
 const active=activeEditorPoint;
 if(!active||!["front","foil"].includes(active.kind)||active.cp===0||active.cp===3)return;
 const segs=active.kind==="front"?getFrontSpline():foilSpline,seg=segs[active.seg];
 if(!seg)return;
 const anchor=seg[active.cp===1?0:3],sx=active.kind==="foil"?state.base:1,sy=active.kind==="foil"?state.thickness*foilUpperFactor():1;
 const length=Math.max(0,Number($("profile-tangent-length")?.value)||0),angle=(Number($("profile-tangent-angle")?.value)||0)*Math.PI/180;
 seg[active.cp]=[anchor[0]+length*Math.cos(angle)/sx,anchor[1]+length*Math.sin(angle)/sy];
 markQuadRearEdited();
 if(active.kind==="front")syncProfileParameters("front");else{enforceFoilMonotonicity();syncProfileParameters("foil");}
 update({interactive});
 if(!interactive)finishFinlabHistoryAction();
}
let activeEditorPoint=null;
function selectEditorPoint(kind,seg,cp,svgId=null){
 const point={seg:Number(seg),cp:Number(cp)};
 activeEditorPoint={kind,seg:point.seg,cp:point.cp,svgId};
 selectedPoint=kind==="outline"?point:null;
 frontSelection=kind==="front"?point:null;
 foilSelection=kind==="foil"?point:null;
 syncEditorSelection();
 updateTangentFields();
}
function syncEditorSelection(){
 document.querySelectorAll("#outline-handles .outline-handle,#tangent-handles .tangent-handle,#front-handles .outline-handle,#front-tangents .tangent-handle,#foil-handles .outline-handle,#foil-tangents .tangent-handle,#top-foil-handles .outline-handle,#top-foil-tangents .tangent-handle").forEach(el=>{
  const kind=el.dataset.kind||"outline",selection=kind==="outline"?selectedPoint:kind==="front"?frontSelection:foilSelection;
  el.classList.toggle("selected",!!selection&&Number(el.dataset.seg)===selection.seg&&Number(el.dataset.cp)===selection.cp);
 });
}
let profileFrame=0,profilePending=null;
function focusProfileHandle(kind,seg,cp,svgId){requestAnimationFrame(()=>{const group=svgId==="top-view"?"top-foil-handles":kind==="front"?"front-handles":"foil-handles",handle=document.querySelector("#"+group+' .handle-hit[data-seg="'+seg+'"][data-cp="'+cp+'"]');if(handle){try{handle.focus({preventScroll:true});}catch(_){handle.focus();}}if(document.activeElement!==handle){const svg=$(svgId);if(svg){if(!svg.hasAttribute("tabindex"))svg.setAttribute("tabindex","0");try{svg.focus({preventScroll:true});}catch(_){svg.focus();}}}});}
function bindProfileEditors(){
 document.querySelectorAll("#front-view,#foil-svg,#top-view").forEach(svg=>{
  svg.addEventListener("pointerdown",e=>{const h=e.target.closest(".handle-hit[data-kind]");if(!h)return;e.preventDefault();const kind=h.dataset.kind,selection={seg:Number(h.dataset.seg),cp:Number(h.dataset.cp)};selectEditorPoint(kind,selection.seg,selection.cp,svg.id);const drag={...selection,pointerId:e.pointerId,moved:false};if(kind==="front"){frontDrag=drag;}else{foilDrag=drag;}svg.setPointerCapture(e.pointerId);focusProfileHandle(kind,selection.seg,selection.cp,svg.id);});
  svg.addEventListener("pointermove",e=>{const kind=svg.id==="front-view"?"front":"foil",drag=kind==="front"?frontDrag:foilDrag;if(!drag||drag.pointerId!==e.pointerId)return;profilePending={svg,kind,pointerId:e.pointerId,x:e.clientX,y:e.clientY};if(profileFrame)return;profileFrame=requestAnimationFrame(()=>{profileFrame=0;const job=profilePending;if(!job)return;const {svg,kind,pointerId,x,y}=job,drag=kind==="front"?frontDrag:foilDrag;if(!drag||drag.pointerId!==pointerId)return;const pt=svg.createSVGPoint();pt.x=x;pt.y=y;const local=pt.matrixTransform(svg.getScreenCTM().inverse()),map=kind==="front"?frontMap():(svg.id==="top-view"?topFoilMap():foilMap()),p=map.toModel([local.x,local.y]),segs=kind==="front"?getFrontSpline():foilSpline,seg=segs[drag.seg],cp=drag.cp;drag.moved=true;markQuadRearEdited();if(kind==="front"){p[0]=Math.max(0,Math.min(state.thickness*1.5,p[0]));p[1]=Math.max(0,Math.min(state.height,p[1]));}else{p[0]=Math.max(0,Math.min(1,p[0]));p[1]=Math.max(0,Math.min(1.25,p[1]));}const dx=p[0]-seg[cp][0],dy=p[1]-seg[cp][1];seg[cp]=p;if(cp===0){seg[1]=[seg[1][0]+dx,seg[1][1]+dy];if(drag.seg>0){segs[drag.seg-1][3]=p;segs[drag.seg-1][2]=[segs[drag.seg-1][2][0]+dx,segs[drag.seg-1][2][1]+dy];}}if(cp===3){seg[2]=[seg[2][0]+dx,seg[2][1]+dy];if(drag.seg<segs.length-1){segs[drag.seg+1][0]=p;segs[drag.seg+1][1]=[segs[drag.seg+1][1][0]+dx,segs[drag.seg+1][1][1]+dy];}}if(kind==="front")syncProfileParameters("front");else{enforceFoilMonotonicity();syncProfileParameters("foil");}updateTechnicalViews(true);updateFoil();});});
  const choose=e=>{const h=e.target.closest?.(".handle-hit[data-kind][data-seg][data-cp]");if(!h)return;const kind=h.dataset.kind,seg=Number(h.dataset.seg),cp=Number(h.dataset.cp);selectEditorPoint(kind,seg,cp,svg.id);focusProfileHandle(kind,seg,cp,svg.id);};
  svg.addEventListener("click",choose);
  const end=e=>{let moved=false;if(frontDrag?.pointerId===e.pointerId){moved=frontDrag.moved||moved;frontDrag=null;}if(foilDrag?.pointerId===e.pointerId){moved=foilDrag.moved||moved;foilDrag=null;}if(moved){update();finishFinlabHistoryAction();}};svg.addEventListener("pointerup",end);svg.addEventListener("pointercancel",end);
 });
}

function syncOutlineParametersAfterEdit(finalizeHeight=false){
 const shape=getOutlinePoints(),segs=shape.segments||[];
 if(isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform"){
  // Keep Bézier control points in their own coordinate system. Update physical
  // dimensions by changing model scale, never by scaling points: this preserves
  // every tangent vector and every untouched anchor.
  const referenceHeight=Math.max(1,shape.height||state.height),actualSpan=outlineSpanY();
  if(Number.isFinite(actualSpan)&&actualSpan>1e-6){
   state.height=state.height*actualSpan/referenceHeight;
   shape.height=actualSpan;
  }
  const referenceBase=Math.max(1,shape.base||state.base);
  const rootA=segs[0]?.[0],rootB=segs[segs.length-1]?.[3];
  const actualRootChord=rootA&&rootB?Math.abs(rootB[0]-rootA[0]):referenceBase;
  if(Number.isFinite(actualRootChord)&&actualRootChord>1e-6){
   state.base=state.base*actualRootChord/referenceBase;
   shape.base=actualRootChord;
  }
 }else{
  const ys=segs.flatMap(seg=>Array.from({length:121},(_,i)=>bezierPoint(seg,i/120)[1])).filter(Number.isFinite);
  shape.height=Math.max(1,...ys);
 }
 syncKeelBevelParametersFromOutline();
 syncInputs();
}
function syncFreeformOutlineGeometry(){
 if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return false;
 const shape=getOutlinePoints(),segs=shape.segments||[];
 if(!segs.length)return false;
 // Keep the editable Bezier control points as the single source of truth.
 // Recalculate the geometry's reference dimensions from the actual spline
 // after parameter transforms, rather than trusting stale cached metadata.
 const actualHeight=outlineSpanY();
 const rootA=segs[0]?.[0],rootB=segs[segs.length-1]?.[3];
 const actualRootChord=rootA&&rootB?Math.abs(rootB[0]-rootA[0]):NaN;
 if(Number.isFinite(actualHeight)&&actualHeight>1e-6)shape.height=actualHeight;
 if(Number.isFinite(actualRootChord)&&actualRootChord>1e-6)shape.base=actualRootChord;
 return true;
}
function nudgeOutlinePoint(segIndex,cp,dx,dy){
 markQuadRearEdited();
 const segs=getOutlinePoints().segments,seg=segs[segIndex];if(!seg)return;
 const p=[seg[cp][0]+dx,seg[cp][1]+dy];
 if(cp===0||cp===3){p[1]=Math.max(0,p[1]);syncBezierJoin(segIndex,cp,p);}else{seg[cp]=p;syncCoupledTangent(segIndex,cp);}
 selectEditorPoint("outline",segIndex,cp);syncOutlineParametersAfterEdit(true);update({interactive:true});finishFinlabHistoryAction();requestAnimationFrame(()=>{const h=document.querySelector("#outline-handles .handle-hit[data-seg=\""+segIndex+"\" ][data-cp=\""+cp+"\"]");h?.focus({preventScroll:true});});
}
function bindPointKeyboard(){
 const focusRange=e=>{const range=e.target?.closest?.('input[type="range"]');if(range)requestAnimationFrame(()=>range.focus({preventScroll:true}));};
 document.addEventListener("pointerup",focusRange,true);
 document.addEventListener("touchend",focusRange,{capture:true,passive:true});
 document.addEventListener("focusin",e=>{const h=e.target?.closest?.(".handle-hit[data-seg][data-cp]:not([data-kind])");if(h)selectEditorPoint("outline",h.dataset.seg,h.dataset.cp);});
 document.addEventListener("keydown",e=>{
  if((e.key==="Delete"||e.key==="Backspace")&&isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform"&&selectedPoint&&!["input","textarea","select"].includes(e.target?.tagName?.toLowerCase())){if(deleteOutlineAnchor()){e.preventDefault();e.stopPropagation();return;}}
  if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
  const tag=e.target?.tagName?.toLowerCase();
  if(tag==="input"&&e.target.type==="range"){
   const range=e.target,id=range.id,step=Number(range.step)||1,mult=e.shiftKey?10:e.altKey?.1:1,dir=(e.key==="ArrowRight"||e.key==="ArrowUp")?1:-1;
   if(["height","base","tip","sweep","thickness","cant","concavity"].includes(id)){e.preventDefault();applyControlValue(id,Number(range.value)+dir*step*mult);return;}
   if(id==="base-position"){e.preventDefault();applyBasePosition(Number(range.value)+dir*step*mult);update();return;}
   if(id==="base-lateral"){e.preventDefault();applyBaseLateral(Number(range.value)+dir*step*mult);update();return;}
  }
  if(["input","textarea","select"].includes(tag)||e.target?.isContentEditable)return;
  const focused=e.target?.matches?.(".handle-hit[data-kind][data-seg][data-cp]")?e.target:null;
  const active=focused?{kind:focused.dataset.kind,seg:Number(focused.dataset.seg),cp:Number(focused.dataset.cp),svgId:focused.closest("svg")?.id}:activeEditorPoint;
  if(active&&["front","foil"].includes(active.kind)){markQuadRearEdited();
   const isTangent=active.cp===1||active.cp===2,svgId=active.svgId||focused?.closest("svg")?.id,topView=svgId==="top-view",frontView=active.kind==="front",baseStep=topView?(isTangent?5/3:0.25):frontView&&isTangent?5/3:(isTangent?5:0.5),step=e.altKey?baseStep*.2:e.shiftKey?baseStep*4:baseStep,dx=e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0,dy=e.key==="ArrowDown"?-step:e.key==="ArrowUp"?step:0;
   e.preventDefault();e.stopPropagation();
   const kind=active.kind,si=active.seg,cp=active.cp,segs=kind==="front"?getFrontSpline():foilSpline,seg=segs[si];if(!seg)return;
   const scale=kind==="foil"?.1:1,px=dx*scale,py=dy*scale;const p=[seg[cp][0]+px,seg[cp][1]+py];
   if(kind==="front"){p[0]=Math.max(0,Math.min(state.thickness*1.2,p[0]));p[1]=Math.max(0,Math.min(state.height,p[1]));}else{p[0]=Math.max(0,Math.min(1,p[0]));p[1]=Math.max(0,Math.min(1.25,p[1]));}
   const ox=p[0]-seg[cp][0],oy=p[1]-seg[cp][1];seg[cp]=p;
   if(cp===0){seg[1]=[seg[1][0]+ox,seg[1][1]+oy];if(si>0){segs[si-1][3]=p;segs[si-1][2]=[segs[si-1][2][0]+ox,segs[si-1][2][1]+oy];}}
   if(cp===3){seg[2]=[seg[2][0]+ox,seg[2][1]+oy];if(si<segs.length-1){segs[si+1][0]=p;segs[si+1][1]=[segs[si+1][1][0]+ox,segs[si+1][1][1]+oy];}}
   if(kind==="front")syncProfileParameters("front");else{enforceFoilMonotonicity();syncProfileParameters("foil");}selectEditorPoint(kind,si,cp,svgId);update({interactive:true});saveDesign();focusProfileHandle(kind,si,cp,svgId);return;
  }
  if(selectedPoint){e.preventDefault();e.stopPropagation();const step=e.altKey?.5:e.shiftKey?10:2.5,dx=e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0,dy=e.key==="ArrowDown"?-step:e.key==="ArrowUp"?step:0;nudgeOutlinePoint(selectedPoint.seg,selectedPoint.cp,dx,dy);}
 },true);
}
let outlineFrame=0,outlinePending=null;
function syncReferenceImage(){
 const image=$("reference-image"),file=$("reference-image-file"),cal=$("reference-calibrate"),vis=$("reference-visibility"),clear=$("reference-clear"),opacity=$("reference-opacity"),chord=$("reference-chord");
 if(!image)return;
 const orientButtons=["reference-rotate-left","reference-rotate-right","reference-flip-horizontal","reference-flip-vertical"].map($);
 const settingsCalibrate=$("settings-image-calibrate");if(settingsCalibrate)settingsCalibrate.disabled=!referenceImage;const toolbarCalibrate=$("toolbar-reference-calibrate"),toolbarRemove=$("toolbar-reference-remove");if(toolbarCalibrate)toolbarCalibrate.disabled=!referenceImage;if(toolbarRemove)toolbarRemove.disabled=!referenceImage;
 if(referenceImage){image.setAttribute("href",referenceImage);image.setAttributeNS("http://www.w3.org/1999/xlink","href",referenceImage);image.setAttribute("visibility",referenceVisible?"visible":"hidden");image.style.opacity=String(referenceOpacity);if(cal)cal.disabled=false;if(vis){vis.disabled=false;vis.textContent=referenceVisible?"Ausblenden":"Einblenden";}if(clear)clear.disabled=false;orientButtons.forEach(button=>{if(button)button.disabled=false;});}
 else{image.removeAttribute("href");image.setAttribute("visibility","hidden");if(cal)cal.disabled=true;if(vis)vis.disabled=true;if(clear)clear.disabled=true;orientButtons.forEach(button=>{if(button)button.disabled=true;});}
 if(opacity){opacity.value=String(Math.round(referenceOpacity*100));$("reference-opacity-out").textContent=Math.round(referenceOpacity*100)+" %";}if($("settings-image-opacity"))$("settings-image-opacity").value=String(Math.round(referenceOpacity*100));if($("settings-image-opacity-out"))$("settings-image-opacity-out").textContent=Math.round(referenceOpacity*100)+" %";if($("settings-image-visible"))$("settings-image-visible").checked=referenceVisible;
 if(chord&&!(Number(chord.value)>0)){const target=referenceCalibrationTarget();chord.value=fmtLength(target?.length??state.base);}
 const measureLabel=document.querySelector('label.reference-measure');if(measureLabel){const textNode=[...measureLabel.childNodes].find(n=>n.nodeType===Node.TEXT_NODE);if(textNode)textNode.textContent=state.template==="fin25"?"Reale Strecke A–C ("+unitLabel()+")":"Reale Root-Chord-Länge ("+unitLabel()+")";}
}
function renderReferenceImage(){
 const image=$("reference-image"),points=$("reference-points"),preview=$("reference-import-image"),previewPoints=$("reference-import-points");if(!image)return;
 image.setAttribute("visibility",referenceImage&&referenceVisible?"visible":"hidden");image.style.opacity=String(referenceOpacity);
 const applyTransform=(el,previewMode=false)=>{if(!el)return;let m=referenceOrientation;
  if(referenceCalibration?.matrix&&!previewMode){const b=outlineViewMap().displayToSvg;let a=referenceCalibration.matrix;
   if(referenceCalibration.coordinateSpace!=="display-world-v1"){const det=b[0]*b[3]-b[1]*b[2],inv=[b[3]/det,-b[1]/det,-b[2]/det,b[0]/det,(b[2]*b[5]-b[3]*b[4])/det,(b[1]*b[4]-b[0]*b[5])/det];a=[inv[0]*a[0]+inv[2]*a[1],inv[1]*a[0]+inv[3]*a[1],inv[0]*a[2]+inv[2]*a[3],inv[1]*a[2]+inv[3]*a[3],inv[0]*a[4]+inv[2]*a[5]+inv[4],inv[1]*a[4]+inv[3]*a[5]+inv[5]];referenceCalibration.matrix=a;referenceCalibration.coordinateSpace="display-world-v1";}
   m=affineMultiply(b,affineMultiply(a,referenceOrientation));
  }
  el.setAttribute("transform",`matrix(${m.map(v=>Number(v).toFixed(6)).join(" ")})`);
 };
 if(preview){preview.setAttribute("href",referenceImage||"");preview.setAttributeNS("http://www.w3.org/1999/xlink","href",referenceImage||"");preview.style.opacity=String(referenceOpacity);preview.setAttribute("visibility",referenceImage?"visible":"hidden");}
 applyTransform(image,false);applyTransform(preview,true);
 const markerPoints=referencePickPoints.length===2?referencePickPoints:(referenceCalibration?.points||[]);
 const drawPoints=(g,side=false)=>{if(!g)return;g.replaceChildren();if(!markerPoints.length)return;const ns="http://www.w3.org/2000/svg";let markerMap=null;if(side&&referenceCalibration?.matrix)markerMap=affineMultiply(outlineViewMap().displayToSvg,affineMultiply(referenceCalibration.matrix,referenceOrientation));markerPoints.forEach((p,i)=>{const q=markerMap?affineApply(markerMap,p):p;const circle=document.createElementNS(ns,"circle");circle.setAttribute("cx",q[0]);circle.setAttribute("cy",q[1]);circle.setAttribute("r",side?"5":"7");circle.setAttribute("fill",i?"#48d9e8":"#ffad55");circle.setAttribute("stroke","#fff");circle.setAttribute("stroke-width","1.8");circle.setAttribute("class","reference-calibration-marker");circle.setAttribute("data-reference-point",String(i));if(!side){circle.setAttribute("tabindex","0");circle.setAttribute("role","button");circle.setAttribute("aria-label",i?"Ende der Root Chord":"Anfang der Root Chord");}g.append(circle);});};
 drawPoints(points,true);drawPoints(previewPoints,false);
 const accept=$("reference-modal-accept");if(accept)accept.disabled=referencePickPoints.length!==2;
}
async function loadReferenceImage(file){
 if(!file||!file.type.startsWith("image/"))throw new Error("Bitte eine Bilddatei auswählen.");
 const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error("Bilddatei konnte nicht gelesen werden."));reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file);});
 const img=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error("Bildformat konnte nicht geladen werden."));im.src=url;});
 const max=1800,scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
 referenceImage=canvas.toDataURL("image/jpeg",.86);referenceCalibration=null;referenceOrientation=[1,0,0,1,0,0];referenceVisible=true;referencePickMode=false;referencePickPoints=[];syncReferenceImage();$("reference-status").textContent="Bild geladen. Richte es aus und markiere anschließend die Messpunkte.";openReferenceImportModal(false);updateTechnicalViews(true);saveDesign();
}
function referenceCalibrationTarget(){
 const map=outlineViewMap();
 if(state.template==="fin25"){
  const keel=keelBevelGeometry(),A=keel.segments[0][0],C=keel.C;
  const d1=map.toDisplay(A),d2=map.toDisplay(C);
  return {map,q1:map.toSvg(A,0,0),q2:map.toSvg(C,2,3),d1,d2,length:Math.hypot(C[0]-A[0],C[1]-A[1]),label:"A–C"};
 }
 const hits=rawSplineIntersections(0);
 if(hits.length<2)return null;
 // All templates use the same semantic order: point 1 = leading/front edge,
 // point 2 = trailing/rear edge. Fin 37's native X direction is negative,
 // but that must not reverse the user's point-picking order.
 const leading=hits[0],trailing=hits[hits.length-1];
 const p1=[leading,0],p2=[trailing,0],d1=map.toDisplay(p1),d2=map.toDisplay(p2);
 return {map,q1:map.toSvg(p1,0,0),q2:map.toSvg(p2,0,3),d1,d2,length:Math.max(1,state.base),label:"Root-Chord"};
}
function openReferenceImportModal(startPicking=false){const modal=$("reference-import-modal");if(!modal||!referenceImage)return;modal.hidden=false;document.body.classList.add("reference-modal-open");const target=referenceCalibrationTarget();if(target&&(!referenceCalibration||referenceCalibration.referenceType!==target.label))$("reference-chord").value=fmtNum(target.length);const help=$("reference-modal-point-help");if(help)help.textContent=state.template==="fin25"?"Markiere zuerst Punkt A am vorderen Root-Ende und danach Punkt C am Ende der schrägen Schnittstrecke. Gib anschließend den tatsächlichen Abstand A–C in Millimetern ein.":"Markiere zuerst den Anfang der Root Chord (Leading Edge am Finnenfuß), danach das Ende der Root Chord (Trailing Edge am Finnenfuß). Gib anschließend die tatsächliche Root-Chord-Länge in Millimetern ein.";const status=$("reference-modal-status");if(status)status.textContent=startPicking?"Klicke zuerst den Anfang der Root Chord an.":referenceCalibration?"Bild ist bereits kalibriert. Du kannst die Ausrichtung ändern oder neu kalibrieren.":"Richte zunächst das Bild aus. Die Finnen-Spitze soll nach oben rechts zeigen.";if(startPicking)beginReferenceCalibration();else if(referenceCalibration?.points?.length===2){referencePickPoints=cloneData(referenceCalibration.points);$("reference-chord").value=String(referenceCalibration.chord);$("reference-modal-pick").textContent="Punkte neu setzen";$("reference-modal-pick").disabled=false;}renderReferenceImage();}
function closeReferenceImportModal(){const modal=$("reference-import-modal");if(modal)modal.hidden=true;document.body.classList.remove("reference-modal-open");referencePickMode=false;renderReferenceImage();}
function beginReferenceCalibration(){
 if(!referenceImage)return;
 const target=referenceCalibrationTarget();if(target&&(!referenceCalibration||referenceCalibration.referenceType!==target.label))$("reference-chord").value=fmtNum(target.length);
 referencePickMode=true;referencePickPoints=[];const keel=state.template==="fin25";
 $("reference-modal-status").textContent=keel?"Punkt A am vorderen Root-Ende anklicken. Danach Punkt C am Ende der schrägen Schnittstrecke.":"Zuerst den Anfang der Root Chord anklicken: Leading Edge am Finnenfuß.";
 $("reference-modal-pick").textContent="Messpunkte werden gesetzt …";$("reference-modal-pick").disabled=true;$("reference-modal-accept").disabled=true;renderReferenceImage();
}
function affineApply(m,p){return [m[0]*p[0]+m[2]*p[1]+m[4],m[1]*p[0]+m[3]*p[1]+m[5]];}
function rebuildReferenceCalibration(){
 const chord=Number($("reference-chord").value),target=referenceCalibrationTarget();if(!(chord>0&&chord<=1000)||!target||referencePickPoints.length!==2)return false;
 const {d1,d2,length,label}=target,dx=d2[0]-d1[0],dy=d2[1]-d1[1],len=Math.hypot(dx,dy);if(len<1e-8||length<1e-8)return false;
 const desired=len*(chord/length),q2=[d1[0]+dx/len*desired,d1[1]+dy/len*desired],p1=referencePickPoints[0],p2=referencePickPoints[1],local1=affineApply(affineInverse(referenceOrientation),p1),local2=affineApply(affineInverse(referenceOrientation),p2),ivx=local2[0]-local1[0],ivy=local2[1]-local1[1],iv2=ivx*ivx+ivy*ivy;if(iv2<4)return false;
 // Image/SVG pick coordinates have Y downward; FINLAB model coordinates have Y upward.
 // Therefore the image -> model similarity must reverse handedness (negative determinant).
 // Point 1 is always the leading/front root endpoint, point 2 the trailing/rear endpoint.
 const wx=q2[0]-d1[0],wy=q2[1]-d1[1],a=(wx*ivx-wy*ivy)/iv2,b=(wx*ivy+wy*ivx)/iv2,c=b,d=-a,e=d1[0]-a*local1[0]-c*local1[1],f=d1[1]-b*local1[0]-d*local1[1];
 referenceCalibration={matrix:[a,b,c,d,e,f],chord,points:cloneData(referencePickPoints),referenceType:label,coordinateSpace:"display-world-v1"};return true;
}
function finishReferenceCalibration(){
 const chord=Number($("reference-chord").value);if(!(chord>0&&chord<=1000)){ $("reference-status").textContent="Bitte eine gültige Referenzlänge in mm eingeben.";return;}
 if(!rebuildReferenceCalibration()){$("reference-status").textContent="Die Messpunkte liegen zu nah beieinander oder die Referenzstrecke ist ungültig. Bitte Punkte korrigieren.";return;}
 const label=referenceCalibration.referenceType;referencePickMode=false;referenceVisible=true;syncReferenceImage();$("reference-status").textContent="Referenzbild maßstäblich ausgerichtet · "+label+" "+fmtNum(chord)+" mm.";$("reference-modal-status").textContent="Kalibrierung übernommen: "+label+" = "+fmtNum(chord)+" mm. Kehre zur Formansicht zurück.";$("reference-modal-pick").textContent="Punkte setzen";$("reference-modal-pick").disabled=false;renderReferenceImage();saveDesign();closeReferenceImportModal();document.querySelector('.tab[data-tab="shape"]')?.click();
}
function bindReferenceImage(){
 const file=$("reference-image-file"),preview=$("reference-import-preview");
 window.finlabOpenReferenceCalibration=()=>openReferenceImportModal(true);
 file?.addEventListener("change",async e=>{try{await loadReferenceImage(e.target.files?.[0]);}catch(err){$("reference-status").textContent="Bildimport fehlgeschlagen: "+err.message;}});
 $("reference-calibrate")?.addEventListener("click",()=>openReferenceImportModal(true));
 $("reference-rotate-left")?.addEventListener("click",()=>orientReferenceImage("rotateLeft"));
 $("reference-rotate-right")?.addEventListener("click",()=>orientReferenceImage("rotateRight"));
 $("reference-flip-horizontal")?.addEventListener("click",()=>orientReferenceImage("flipHorizontal"));
 $("reference-flip-vertical")?.addEventListener("click",()=>orientReferenceImage("flipVertical"));
 $("reference-modal-rotate-left")?.addEventListener("click",()=>orientReferenceImage("rotateLeft"));
 $("reference-modal-rotate-right")?.addEventListener("click",()=>orientReferenceImage("rotateRight"));
 $("reference-modal-flip-horizontal")?.addEventListener("click",()=>orientReferenceImage("flipHorizontal"));
 $("reference-modal-flip-vertical")?.addEventListener("click",()=>orientReferenceImage("flipVertical"));
 $("reference-modal-pick")?.addEventListener("click",beginReferenceCalibration);
 $("reference-modal-accept")?.addEventListener("click",()=>{if(referencePickPoints.length===2)finishReferenceCalibration();});
 $("reference-modal-close")?.addEventListener("click",closeReferenceImportModal);
 $("reference-modal-remove")?.addEventListener("click",()=>{$("reference-clear")?.click();closeReferenceImportModal();});
 $("reference-visibility")?.addEventListener("click",()=>{referenceVisible=!referenceVisible;syncReferenceImage();renderReferenceImage();saveDesign();});
 const removeReferenceImage=()=>{referenceImage=null;referenceCalibration=null;referenceOrientation=[1,0,0,1,0,0];referencePickMode=false;referencePickPoints=[];if(file)file.value="";syncReferenceImage();$("reference-status").textContent="Kein Referenzbild geladen.";renderReferenceImage();saveDesign();};window.finlabRemoveReferenceImage=removeReferenceImage;$("reference-clear")?.addEventListener("click",removeReferenceImage);
 $("reference-opacity")?.addEventListener("input",e=>{referenceOpacity=Number(e.target.value)/100;syncReferenceImage();renderReferenceImage();saveDesign();});
 let markerDrag=null;const pointFromEvent=(svg,e)=>{const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());};
 preview?.addEventListener("pointerdown",e=>{const marker=e.target.closest("[data-reference-point]");if(marker&&referencePickPoints.length===2){e.preventDefault();e.stopPropagation();markerDrag={index:Number(marker.dataset.referencePoint),pointerId:e.pointerId};marker.focus?.();preview.setPointerCapture(e.pointerId);return;}if(!referencePickMode)return;e.preventDefault();e.stopPropagation();const q=pointFromEvent(preview,e);referencePickPoints.push([q.x,q.y]);if(referencePickPoints.length===1)$("reference-modal-status").textContent=state.template==="fin25"?"Punkt A markiert. Jetzt Punkt C anklicken.":"Anfang der Root Chord markiert. Jetzt das Ende der Root Chord anklicken.";else if(referencePickPoints.length===2){referencePickMode=false;$("reference-modal-pick").textContent="Punkte neu setzen";$("reference-modal-pick").disabled=false;$("reference-modal-status").textContent="Beide Punkte gesetzt. Du kannst sie durch Ziehen oder Auswählen und Pfeiltasten korrigieren. Danach die reale Länge eingeben und übernehmen.";}renderReferenceImage();},true);
 preview?.addEventListener("pointermove",e=>{if(!markerDrag||markerDrag.pointerId!==e.pointerId)return;const q=pointFromEvent(preview,e);referencePickPoints[markerDrag.index]=[q.x,q.y];renderReferenceImage();});
 preview?.addEventListener("pointerup",e=>{if(!markerDrag||markerDrag.pointerId!==e.pointerId)return;markerDrag=null;rebuildReferenceCalibration();renderReferenceImage();});
 preview?.addEventListener("pointercancel",()=>{markerDrag=null;});
 preview?.addEventListener("keydown",e=>{const marker=e.target.closest("[data-reference-point]");if(!marker)return;const step=e.shiftKey?5:e.altKey?.25:1,idx=Number(marker.dataset.referencePoint),p=referencePickPoints[idx];let dx=0,dy=0;if(e.key==="ArrowLeft")dx=-step;else if(e.key==="ArrowRight")dx=step;else if(e.key==="ArrowUp")dy=-step;else if(e.key==="ArrowDown")dy=step;else return;e.preventDefault();referencePickPoints[idx]=[p[0]+dx,p[1]+dy];rebuildReferenceCalibration();renderReferenceImage();$("reference-import-preview").querySelector('[data-reference-point="'+idx+'"]')?.focus();});
 $("reference-chord")?.addEventListener("input",()=>{$("reference-modal-accept").disabled=referencePickPoints.length!==2||!(Number($("reference-chord").value)>0);});
 syncReferenceImage();
}
function outlineAnchorIndex(sel){return sel?.cp===3?sel.seg:sel?.cp===0?sel.seg-1:-1;}
function toggleOutlineTangentCoupling(){
 if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return;
 if(!selectedPoint||![0,3].includes(selectedPoint.cp))return;const index=outlineAnchorIndex(selectedPoint),shape=getOutlinePoints(),segs=shape.segments||[];if(index<0||index>=segs.length-1)return;
 shape.unlinkedAnchors=Array.isArray(shape.unlinkedAnchors)?shape.unlinkedAnchors:[];const at=shape.unlinkedAnchors.indexOf(index);if(at>=0){shape.unlinkedAnchors.splice(at,1);syncCoupledTangent(index+1,1);}else shape.unlinkedAnchors.push(index);
 updateTangentFields();drawOutlineHandles(false);finishFinlabHistoryAction();
}
function syncCoupledTangent(segIndex,cpIndex){
 const shape=getOutlinePoints(),segs=shape.segments||[],index=cpIndex===1?segIndex-1:cpIndex===2?segIndex:-1;
 if(index<0||index>=segs.length-1||shape.unlinkedAnchors?.includes(index))return;
 const anchor=cpIndex===1?segs[segIndex][0]:segs[segIndex][3],moved=cpIndex===1?segs[segIndex][1]:segs[segIndex][2],other=cpIndex===1?segs[segIndex-1][2]:segs[segIndex+1][1];
 const len=Math.hypot(other[0]-anchor[0],other[1]-anchor[1]),dx=moved[0]-anchor[0],dy=moved[1]-anchor[1],norm=Math.hypot(dx,dy);if(norm<1e-9)return;
 const target=[anchor[0]-dx/norm*len,anchor[1]-dy/norm*len];if(cpIndex===1)segs[segIndex-1][2]=target;else segs[segIndex+1][1]=target;
}
function syncOutlineEditorMode(){
 const enabled=isOutlineFreeformSupported(),editor=$("outline-editor");if(editor)editor.hidden=!enabled;
 if(!enabled){selectedPoint=null;dragPoint=null;outlineAddPointArmed=false;drawOutlineHandles();return;}
 const free=userPrefs.outlineEditMode==="freeform";
 $("outline-mode-parameter")?.classList.toggle("active",!free);$("outline-mode-freeform")?.classList.toggle("active",free);
 $("outline-mode-parameter")?.setAttribute("aria-pressed",String(!free));$("outline-mode-freeform")?.setAttribute("aria-pressed",String(free));
 $("outline-freeform-tools").hidden=!free;
  $("fullscreen-outline-tools")?.toggleAttribute("hidden",!free);
 $("geometry-parameters").open=!free;
 const editable=Array.isArray(getOutlinePoints().segments);$("outline-add-point").disabled=!editable;
 $("outline-mode-description").textContent=free&&!editable?"Diese importierte SVG-Kontur ist derzeit nicht als Bézier-Spline editierbar. Bitte zuerst eine Bézier-Vorlage auswählen.":free?"Ankerpunkte direkt auf der Kontur verschieben. Tangenten steuern den Kurvenverlauf; Doppelklick fügt Punkte hinzu.":"Grundform über die Schieberegler bearbeiten. Die Seitenansicht bleibt frei von Referenz- und Kontrollpunkten.";
 drawOutlineHandles();
}
function insertOutlinePointAt(clientX,clientY){
 if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return false;
 const svg=$("side-view"),segs=getOutlinePoints().segments;if(!Array.isArray(segs)||!segs.length)return false;const map=outlineViewMap();let best={distance:Infinity,seg:-1,t:0};
 for(let si=0;si<segs.length;si++)for(let k=0;k<=160;k++){const t=k/160,q=map.toSvg(bezierPoint(segs[si],t),si,0),p=svg.createSVGPoint();p.x=q[0];p.y=q[1];const screen=p.matrixTransform(svg.getScreenCTM()),d=Math.hypot(screen.x-clientX,screen.y-clientY);if(d<best.distance)best={distance:d,seg:si,t};}
 if(best.distance>22||best.seg<0)return false;
 const seg=segs[best.seg],t=Math.max(.001,Math.min(.999,best.t)),lerp=(a,b)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],p01=lerp(seg[0],seg[1]),p12=lerp(seg[1],seg[2]),p23=lerp(seg[2],seg[3]),p012=lerp(p01,p12),p123=lerp(p12,p23),point=lerp(p012,p123);
 markQuadRearEdited();outlineLastInsertAt=Date.now();segs.splice(best.seg,1,[seg[0],p01,p012,point],[point,p123,p23,seg[3]]);
 const shape=getOutlinePoints();shape.unlinkedAnchors=(shape.unlinkedAnchors||[]).map(i=>i>best.seg?i+1:i);selectedPoint={seg:best.seg,cp:3};activeEditorPoint={kind:"outline",seg:best.seg,cp:3};syncOutlineParametersAfterEdit(true);update();finishFinlabHistoryAction();return true;
}
function mergeBezierSegments(a,b){
 // Keep the outer endpoint handles fixed. Deletion removes only the shared
 // anchor and its two inner handles; it must never rescale the surviving handles.
 return [[...a[0]],[...a[1]],[...b[2]],[...b[3]]];
}
function deleteOutlineAnchor(){
 if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return false;
 if(!selectedPoint||![0,3].includes(selectedPoint.cp))return false;const index=selectedPoint.cp===3?selectedPoint.seg:selectedPoint.seg-1,shape=getOutlinePoints(),segs=shape.segments;
 if(!Array.isArray(segs)||index<0||index>=segs.length-1)return false;markQuadRearEdited();segs.splice(index,2,mergeBezierSegments(segs[index],segs[index+1]));
 shape.unlinkedAnchors=(shape.unlinkedAnchors||[]).filter(i=>i!==index).map(i=>i>index?i-1:i);selectedPoint={seg:index,cp:0};activeEditorPoint={kind:"outline",seg:index,cp:0};syncOutlineParametersAfterEdit(true);update();finishFinlabHistoryAction();return true;
}
function bindOutlineEditor(){
 const svg=$("side-view");
 $("outline-mode-parameter")?.addEventListener("click",()=>{outlineFixedViewTransform=null;userPrefs.outlineEditMode="parameter";selectedPoint=null;outlineAddPointArmed=false;$("outline-add-point").textContent="＋ Punkt hinzufügen";$("fullscreen-outline-add")?.classList.remove("is-armed");$("fullscreen-outline-add")?.setAttribute("aria-pressed","false");savePrefs();syncOutlineEditorMode();update({skipSave:true});});
 $("outline-mode-freeform")?.addEventListener("click",()=>{outlineFixedViewTransform=null;userPrefs.outlineEditMode="freeform";savePrefs();syncOutlineEditorMode();update({skipSave:true});});
 const armOutlinePointInsert=()=>{
  if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return;
  outlineAddPointArmed=true;
  $("outline-mode-description").textContent="Jetzt auf die gewünschte Stelle der Kontur tippen oder klicken.";
  $("outline-add-point").textContent="Kontur anklicken …";
  $("fullscreen-outline-add")?.classList.add("is-armed");
  $("fullscreen-outline-add")?.setAttribute("aria-pressed","true");
 };
 const disarmOutlinePointInsert=()=>{
  outlineAddPointArmed=false;
  $("outline-add-point").textContent="＋ Punkt hinzufügen";
  $("fullscreen-outline-add")?.classList.remove("is-armed");
  $("fullscreen-outline-add")?.setAttribute("aria-pressed","false");
 };
 $("outline-add-point")?.addEventListener("click",armOutlinePointInsert);
 $("fullscreen-outline-add")?.addEventListener("click",armOutlinePointInsert);
 $("outline-delete-point")?.addEventListener("click",deleteOutlineAnchor);
 $("fullscreen-outline-delete")?.addEventListener("click",deleteOutlineAnchor);
 $("outline-freeform-tools")?.addEventListener("click",e=>{if(e.target.closest("#toggle-tangent-coupling"))toggleOutlineTangentCoupling();});
 bindRepresentativeEditor(svg);
 // On touchscreens several Bézier handles can overlap. Select the geometrically
 // nearest visible handle in CSS pixels instead of trusting SVG paint order.
 const nearestOutlineHandle=(clientX,clientY)=>{
  const candidates=[...svg.querySelectorAll("#outline-handles .handle-hit[data-seg][data-cp],#tangent-handles .handle-hit[data-seg][data-cp]")];
  let best=null,bestDistance=Infinity;
  for(const el of candidates){const p=svg.createSVGPoint();p.x=Number(el.getAttribute("cx"));p.y=Number(el.getAttribute("cy"));const screen=p.matrixTransform(svg.getScreenCTM());const distance=Math.hypot(screen.x-clientX,screen.y-clientY);if(distance<bestDistance){bestDistance=distance;best=el;}}
  return bestDistance<=38?best:null;
 };
 svg.addEventListener("pointerdown",e=>{if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform")return;const handle=nearestOutlineHandle(e.clientX,e.clientY);if(!handle)return;e.preventDefault();e.stopPropagation();dragPoint={seg:Number(handle.dataset.seg),cp:Number(handle.dataset.cp),side:outlineSideSign(getOutlinePoints().segments[Number(handle.dataset.seg)][Number(handle.dataset.cp)]),pointerId:e.pointerId,map:outlineViewMap()};selectEditorPoint("outline",dragPoint.seg,dragPoint.cp);svg.setPointerCapture(e.pointerId);requestAnimationFrame(()=>{const h=document.querySelector("#outline-handles .handle-hit[data-seg='"+selectedPoint.seg+"'][data-cp='"+selectedPoint.cp+"']");h?.focus({preventScroll:true});});});
 const applyOutlineDrag=job=>{
  if(!job||!dragPoint||dragPoint.pointerId!==job.pointerId)return;
  const ctm=svg.getScreenCTM();if(!ctm)return;
  const pt=svg.createSVGPoint();pt.x=job.x;pt.y=job.y;
  const local=pt.matrixTransform(ctm.inverse()),map=dragPoint.map;
  const p=snapEditorPoint(map.toModel([local.x,local.y],dragPoint.seg,dragPoint.cp,dragPoint.side));
  const seg=getOutlinePoints().segments[dragPoint.seg],cp=dragPoint.cp;
  if(!seg)return;
  markQuadRearEdited();
  if(cp===0||cp===3){p[1]=Math.max(0,p[1]);syncBezierJoin(dragPoint.seg,cp,p);}
  else{seg[cp]=p;syncCoupledTangent(dragPoint.seg,cp);}
  syncOutlineParametersAfterEdit(false);
  $("side-view-path").setAttribute("d",bezierOutlinePath(map));drawOutlineHandles(false);
 };
 const queueOutlineDrag=e=>{
  if(!dragPoint||dragPoint.pointerId!==e.pointerId)return;
  outlinePending={x:e.clientX,y:e.clientY,pointerId:e.pointerId};
  if(outlineFrame)return;
  outlineFrame=requestAnimationFrame(()=>{outlineFrame=0;const job=outlinePending;outlinePending=null;applyOutlineDrag(job);});
 };
 // Listen on window as well as relying on pointer capture. Safari/iPad can
 // occasionally drop SVG pointer delivery when a dragged handle approaches
 // or crosses the SVG viewport edge.
 window.addEventListener("pointermove",queueOutlineDrag,true);
 svg.addEventListener("click",e=>{if(isOutlineFreeformSupported()&&userPrefs.outlineEditMode==="freeform"&&outlineAddPointArmed){if(insertOutlinePointAt(e.clientX,e.clientY)){disarmOutlinePointInsert();syncOutlineEditorMode();}}});
 svg.addEventListener("dblclick",e=>{if(!isOutlineFreeformSupported()||userPrefs.outlineEditMode!=="freeform"||Date.now()-outlineLastInsertAt<400)return;e.preventDefault();insertOutlinePointAt(e.clientX,e.clientY);});
 const finish=e=>{
  if(!dragPoint||dragPoint.pointerId!==e.pointerId)return;
  if(outlineFrame){cancelAnimationFrame(outlineFrame);outlineFrame=0;}
  const pending=outlinePending;outlinePending=null;if(pending)applyOutlineDrag(pending);
  dragPoint=null;
  try{if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);}catch{}
  syncOutlineParametersAfterEdit(true);update();finishFinlabHistoryAction();
 };
 window.addEventListener("pointerup",finish,true);
 window.addEventListener("pointercancel",finish,true);
 // Do not cancel a drag on lostpointercapture: window-level pointer tracking
 // continues it, which avoids a dropped tip handle at the viewport boundary.

}

async function importOutline(file){
 markQuadRearEdited();
 const source=await file.text(),doc=new DOMParser().parseFromString(source,"image/svg+xml");
 if(doc.querySelector("parsererror"))throw new Error("Die SVG-Datei ist fehlerhaft.");
 const nodes=[...doc.querySelectorAll("path,polygon,polyline")];if(!nodes.length)throw new Error("Keine SVG-Kontur gefunden (path, polygon oder polyline).");if(nodes.length>1)throw new Error("Bitte eine einzelne geschlossene Finnenkontur importieren. Hilfs- und Maßlinien vorher aus der SVG entfernen.");
 let pts=[];
 for(const node of nodes){
  if(node.tagName.toLowerCase()==="path"){
   const len=node.getTotalLength(),n=Math.max(100,Math.min(600,Math.ceil(len/2)));
   for(let i=0;i<n;i++){const p=node.getPointAtLength(len*i/n);pts.push([p.x,p.y]);}
  }else{
   const raw=node.getAttribute("points")||"";pts.push(...raw.trim().split(/[\s,]+/).reduce((a,v,i,arr)=>{if(i%2===0&&arr[i+1]!==undefined)a.push([Number(v),Number(arr[i+1])]);return a;},[]));
  }
 }
 pts=pts.filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
 if(pts.length<12)throw new Error("Die Kontur enthält zu wenige Punkte.");
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 if(maxX-minX<1e-6||maxY-minY<1e-6)throw new Error("Die Kontur hat keine brauchbare Fläche.");
 let normalized=pts.map(([x,y])=>[(x-minX)/(maxX-minX),1-(y-minY)/(maxY-minY)]);
 const area=normalized.reduce((a,p,i)=>{const q=normalized[(i+1)%normalized.length];return a+p[0]*q[1]-q[0]*p[1];},0);
 if(Math.abs(area)<.01)throw new Error("Die importierte Kontur ist nicht geschlossen oder hat keine Fläche.");
 const normalizedOutline=normalized;const aspect=(maxX-minX)/(maxY-minY);const lead=[],trail=[];
 for(let k=0;k<=6;k++){const v=k/6,y=k===0?1e-7:k===6?1-1e-7:v;const hits=[];for(let i=0;i<normalizedOutline.length;i++){const a=normalizedOutline[i],b=normalizedOutline[(i+1)%normalizedOutline.length];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y)){const t=(y-a[1])/(b[1]-a[1]);hits.push(a[0]+t*(b[0]-a[0]));}}hits.sort((a,b)=>a-b);if(hits.length>=2){lead.push([hits[0]*state.height*aspect,v*state.height]);trail.push([hits[hits.length-1]*state.height*aspect,v*state.height]);}}
 if(lead.length<3)throw new Error("Die SVG-Kontur muss eine geschlossene Finnen-Seitenkontur sein.");
 outlinePoints={lead,trail,base:Math.max(1,trail[0][0]-lead[0][0]),height:state.height};state.base=outlinePoints.base;importedOutline=null;importedAspect=1;state.template="custom";$("template").value="custom";syncInputs();update();
 $("outline-status").textContent=file.name+" · "+pts.length+" Stützpunkte · importiert";
}
function metrics(){const p=outline();let area=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];area+=a[0]*b[1]-b[0]*a[1];}area=Math.abs(area/2);$("read-area").textContent=String(Number((area*unitFactor()*unitFactor()).toFixed(Number(userPrefs.decimals)||0)))+" "+unitLabel()+"²";$("read-volume").textContent=String(Number((area*state.thickness*.52*unitFactor()*unitFactor()*unitFactor()).toFixed(Number(userPrefs.decimals)||0)))+" "+unitLabel()+"³";}
function pathFor(points,width,height,pad=12){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),sx=(width-2*pad)/Math.max(1,maxX-minX),sy=(height-2*pad)/Math.max(1,maxY-minY),scale=Math.min(sx,sy),ox=(width-(maxX-minX)*scale)/2,oy=(height-(maxY-minY)*scale)/2;return points.map((p,i)=>(i?"L":"M")+(ox+(p[0]-minX)*scale).toFixed(2)+","+(height-oy-(p[1]-minY)*scale).toFixed(2)).join(" ")+" Z";}
function frontMap(){const scale=480/Math.max(1,state.height),ox=160,baseY=510;return {toSvg:p=>[ox+p[0]*scale,baseY-p[1]*scale],toModel:p=>[(p[0]-ox)/scale,(baseY-p[1])/scale]};}
function foilUpperFactor(){return state.foilType==="symmetric"?.5:state.foilType==="flat"?1:.9;}
function foilDisplayScale(){const extent=Math.max(.001,state.thickness*foilUpperFactor(),state.concavity||0);return Math.min(290/Math.max(1,state.base),45/extent);}
function foilMap(){const scale=foilDisplayScale()*state.thickness*foilUpperFactor();return {toSvg:p=>[15+p[0]*290,55-p[1]*scale],toModel:p=>[(p[0]-15)/290,(55-p[1])/scale]};}
function topFoilMap(){const scale=foilDisplayScale()*state.thickness*foilUpperFactor();return {toSvg:p=>[15+p[0]*290,85-p[1]*scale],toModel:p=>[(p[0]-15)/290,(85-p[1])/scale]};}
function renderBezierHandles(svgId,groupId,tangentId,segs,map,selection,kind){
 const g=$(groupId),tg=$(tangentId);if(!g||!tg)return;
 const ns="http://www.w3.org/2000/svg",make=(tag,attrs)=>{const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,String(v)));return el;};
 const anchors=[],handles=[],lines=[];
 segs.forEach((seg,si)=>{
  [[0,1],[3,2]].forEach(([ai,hi])=>{const a=map.toSvg(seg[ai]),h=map.toSvg(seg[hi]);lines.push(make("line",{class:"tangent-line",x1:a[0],y1:a[1],x2:h[0],y2:h[1],"pointer-events":"none"}));});
  seg.forEach((p,pi)=>{   if(pi===0&&si>0)return;
   // The final front-view anchor is the fixed physical fin height. Keep its
   // tangent line and editable handle, but do not expose a draggable anchor.
   if(kind==="front"&&si===segs.length-1&&pi===3)return;
   const q=map.toSvg(p),active=selection?.seg===si&&selection?.cp===pi,anchor=pi===0||pi===3;
   const hit=make("circle",{class:"handle-hit","data-kind":kind,"data-seg":si,"data-cp":pi,cx:q[0],cy:q[1],r:14,fill:"transparent",stroke:"transparent","pointer-events":"all",tabindex:0,role:"button","aria-label":(anchor?"Ankerpunkt":"Tangentenpunkt")+" "+(si+1)});const el=make("circle",{class:(anchor?"outline-handle":"tangent-handle")+(active?" selected":""),"data-kind":kind,"data-seg":si,"data-cp":pi,cx:q[0],cy:q[1],r:anchor?7:6,fill:anchor?"#fff1dc":"#ffad55",stroke:"#172630","stroke-width":2,"vector-effect":"non-scaling-stroke","pointer-events":"none"});
   el.style.cursor="grab";el.style.opacity="1";el.style.visibility="visible";
   (anchor?anchors:handles).push(hit,el);
  });
 });
 g.replaceChildren(...anchors);tg.replaceChildren(...lines,...handles);
}
function updateTechnicalViews(interactive=false){const map=outlineViewMap();renderReferenceImage();$("side-view-path").setAttribute("d",bezierOutlinePath(map));const cutOverlay=$("keel-cut-overlay");if(cutOverlay){if(state.setup==="twin"&&state.template==="fin25"){const k=keelBevelGeometry(getOutlinePoints().segments,state.keelBevelCut,state.keelBevelHeight),C=map.toSvg([k.C[0],0]),D=map.toSvg(k.D);cutOverlay.innerHTML=`<path d="M${C[0]},${C[1]} L${D[0]},${D[1]}" class="keel-cut-line"/><circle cx="${C[0]}" cy="${C[1]}" r="4" class="keel-cut-point"/><circle cx="${D[0]}" cy="${D[1]}" r="4" class="keel-cut-point"/><text x="${C[0]-8}" y="${C[1]+16}" class="keel-cut-label">C</text><text x="${D[0]+7}" y="${D[1]-8}" class="keel-cut-label">D</text>`;}else cutOverlay.replaceChildren();}drawOutlineHandles(!interactive);const tm=topFoilMap(),scale=foilDisplayScale(),fmt=p=>{const q=[15+p[0]*290,85-p[1]*scale];return q[0].toFixed(2)+","+q[1].toFixed(2);};const topEdge=[],bottomEdge=[];for(let i=0;i<=120;i++){const u=i/120,f=profile(u,state.thickness);topEdge.push([u,f.top]);bottomEdge.push([u,f.bottom]);}let topPath="M"+fmt(topEdge[0]);for(let i=1;i<topEdge.length;i++)topPath+=" L"+fmt(topEdge[i]);for(let i=bottomEdge.length-1;i>=0;i--)topPath+=" L"+fmt(bottomEdge[i]);topPath+=" Z";$("top-view-path").setAttribute("d",topPath);const front=[];for(let i=0;i<=80;i++){const v=i/80,z=state.height*v,f=profile(.38,frontThicknessAt(v));front.push([f.top,z]);}for(let i=80;i>=0;i--){const v=i/80,z=state.height*v,f=profile(.38,frontThicknessAt(v));front.push([f.bottom,z]);}const fm=frontMap();$("front-view-path").setAttribute("d",front.map((p,i)=>{const q=fm.toSvg(p);return (i?"L":"M")+q[0].toFixed(2)+","+q[1].toFixed(2);}).join(" ")+" Z");renderBezierHandles("front-view","front-handles","front-tangents",getFrontSpline(),frontMap(),frontSelection,"front");renderBezierHandles("foil-svg","foil-handles","foil-tangents",foilSpline,foilMap(),foilSelection,"foil");renderBezierHandles("top-view","top-foil-handles","top-foil-tangents",foilSpline,topFoilMap(),foilSelection,"foil");}
function updateFoil(){const pts=[],scale=foilDisplayScale();for(let i=0;i<=120;i++){const u=i/120,f=profile(u,state.thickness);pts.push([15+u*290,55-f.top*scale]);}for(let i=120;i>=0;i--){const u=i/120,f=profile(u,state.thickness);pts.push([15+u*290,55-f.bottom*scale]);}$("foil-path").setAttribute("d",pts.map((p,i)=>(i?"L":"M")+p[0].toFixed(2)+","+p[1].toFixed(2)).join(" ")+" Z");}
function applyUserPreferences(){
 document.querySelectorAll(".section-title .unit").forEach(el=>el.textContent=unitLabel()+" / °");
 document.querySelectorAll(".view-hint").forEach(el=>el.textContent="Alle Ansichten gleichzeitig · Maße in "+unitLabel());
 document.querySelectorAll(".view-axis").forEach(el=>el.style.display=userPrefs.axes?"":"none");
 syncInputs();syncReferenceImage();update({interactive:true,skipSave:true});
}
function bindSettings(){
 const bindValue=(id,key,convert=v=>v)=>{const el=$(id);if(!el)return;if(el.type==="checkbox")el.checked=!!userPrefs[key];else el.value=String(userPrefs[key]);el.addEventListener("change",()=>{userPrefs[key]=convert(el.type==="checkbox"?el.checked:el.value);savePrefs();if(key==="autosave"||key==="saveInterval")configureAutosaveInterval();applyUserPreferences();});};
 bindValue("settings-unit","unit");bindValue("settings-decimals","decimals",v=>Math.max(0,Math.min(3,Number(v)||0)));
 bindValue("settings-axes","axes",v=>!!v);
 bindValue("settings-snap","snap",v=>!!v);
 bindValue("settings-autosave","autosave",v=>!!v);
 bindValue("settings-save-interval","saveInterval",v=>Math.max(0,Number(v)||0));document.querySelectorAll(".view-axis").forEach(el=>el.style.display=userPrefs.axes?"":"none");
 if($("settings-image-visible")){$("settings-image-visible").checked=referenceVisible;$("settings-image-visible").addEventListener("change",e=>{referenceVisible=e.target.checked;userPrefs.imageVisible=referenceVisible;savePrefs();syncReferenceImage();renderReferenceImage();saveDesign();});}
 if($("settings-image-opacity")){$("settings-image-opacity").value=String(Math.round(referenceOpacity*100));$("settings-image-opacity").addEventListener("input",e=>{referenceOpacity=Number(e.target.value)/100;userPrefs.imageOpacity=Number(e.target.value);$("settings-image-opacity-out").textContent=e.target.value+" %";syncReferenceImage();renderReferenceImage();});$("settings-image-opacity").addEventListener("change",()=>{savePrefs();saveDesign();});}
 $("settings-image-reset")?.addEventListener("click",()=>{referenceOrientation=[1,0,0,1,0,0];referenceCalibration=null;referencePickMode=false;referencePickPoints=[];syncReferenceImage();renderReferenceImage();saveDesign();});
 const guide=$("editor-guide"),closeGuide=()=>{if(guide)guide.hidden=true;try{localStorage.setItem("finlab-editor-guide-seen-v1","1");}catch{}};
 $("editor-guide-open")?.addEventListener("click",()=>{if(guide)guide.hidden=false;});$("editor-guide-close")?.addEventListener("click",closeGuide);$("editor-guide-ok")?.addEventListener("click",closeGuide);guide?.addEventListener("click",e=>{if(e.target===guide)closeGuide();});
 try{if(!localStorage.getItem("finlab-editor-guide-seen-v1")&&guide)guide.hidden=false;}catch{}
 const settingsOpen=$("toolbar-settings");settingsOpen?.addEventListener("click",()=>{["settings-unit","settings-decimals","settings-axes","settings-snap","settings-autosave","settings-save-interval"].forEach(id=>{const el=$(id),key=({ "settings-unit":"unit","settings-decimals":"decimals","settings-axes":"axes","settings-snap":"snap","settings-autosave":"autosave","settings-save-interval":"saveInterval"})[id];if(el){if(el.type==="checkbox")el.checked=!!userPrefs[key];else el.value=String(userPrefs[key]);}});if($("settings-image-visible"))$("settings-image-visible").checked=referenceVisible;if($("settings-image-opacity"))$("settings-image-opacity").value=String(Math.round(referenceOpacity*100));if($("settings-image-opacity-out"))$("settings-image-opacity-out").textContent=Math.round(referenceOpacity*100)+" %";});
 if(window.finlabGetGridVisible&&$("settings-grid"))$("settings-grid").checked=window.finlabGetGridVisible();
}
let autosaveIntervalTimer=0;
function configureAutosaveInterval(){if(autosaveIntervalTimer)clearInterval(autosaveIntervalTimer);autosaveIntervalTimer=0;if(userPrefs.autosave&&Number(userPrefs.saveInterval)>0)autosaveIntervalTimer=setInterval(()=>saveDesign(),Number(userPrefs.saveInterval)*1000);}
function update(options={}){document.querySelectorAll(".section-title .unit").forEach(el=>el.textContent=unitLabel()+" / °");document.querySelectorAll(".view-hint").forEach(el=>el.textContent="Alle Ansichten gleichzeitig · Maße in "+unitLabel());const interactive=!!options.interactive;ensureFin37NativeOrientation();syncQuadControls();syncInputs();if(!outlinePoints?.lead){const tipHits=splineIntersections(state.height-1e-5);sourceTipWidth=tipHits.length>1?(tipHits[tipHits.length-1]-tipHits[0])*(state.base/(getOutlinePoints().base||(sourceSplines[state.template]||sourceSplines.fin37).base)):0;}else sourceTipWidth=0;[...definitions,...foilDefs].forEach(([id,label])=>{if($(id+"-out"))$(id+"-out").textContent=fmtLength(state[id]??0)+(id==="cant"?"°":" "+unitLabel());});$("read-height").textContent=fmtLength(state.height)+" "+unitLabel();$("read-base").textContent=fmtLength(state.base)+" "+unitLabel();$("read-tip").textContent=fmtLength(state.tip)+" "+unitLabel();$("read-thick").textContent=fmtLength(state.thickness)+" "+unitLabel();$("base-position").value=fmtNum(state.basePosition??35);if($("base-position-value"))$("base-position-value").value=fmtNum(state.basePosition??35);$("base-position-out").textContent=fmtNum(state.basePosition??35)+"%";$("base-lateral").value=fmtNum(state.baseLateral??0);if($("base-lateral-value"))$("base-lateral-value").value=fmtNum(state.baseLateral??0);$("base-lateral-out").textContent=fmtLength(state.baseLateral??0)+" "+unitLabel();$("model-label").textContent=state.setup==="quad"?"Quad · "+(quadFin==="front"?"Frontfin":"Rearfin"): $("setup").selectedOptions[0].text+" · "+(state.finType==="center"?"Centerfin":"Sidefin");try{makeFin(interactive,!!options.historyRestore);}catch(error){console.error("FINLAB 3D-Modell konnte nicht aufgebaut werden:",error);setGeometryStatus("3D-Aufbau fehlgeschlagen: "+(error?.message||error),"error");}if(!interactive){metrics();if(!options.skipSave&&userPrefs.autosave&&Number(userPrefs.saveInterval)===0)saveDesign();}updateFoil();updateTechnicalViews(interactive);applyViewLayout(document.querySelector(".tab.active")?.dataset.tab||"shape");}
function setView(mode){viewMode=mode;document.querySelectorAll(".view-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===mode));if(mode==="3d"){camera.position.set(220,170,260);controls.enableRotate=true;}else if(mode==="side"){camera.position.set(0,0,420);controls.enableRotate=false;}else{camera.position.set(420,0,0);controls.enableRotate=false;}controls.target.set(0,0,0);controls.update();}
document.querySelectorAll(".view-btn").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));
function download(name,blob){const a=document.createElement("a"),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function geometryToSTL(geometry,name="FINLAB"){
 const pos=geometry.getAttribute("position"),idx=geometry.index,parts=[];
 if(!pos)throw new Error("Exportgeometrie enthält keine Positionsdaten.");
 const count=idx?idx.count:pos.count;
 parts.push("solid "+name+"\n");
 for(let i=0;i+2<count;i+=3){
  const ia=idx?idx.getX(i):i,ib=idx?idx.getX(i+1):i+1,ic=idx?idx.getX(i+2):i+2;
  const p=new THREE.Vector3().fromBufferAttribute(pos,ia),q=new THREE.Vector3().fromBufferAttribute(pos,ib),r=new THREE.Vector3().fromBufferAttribute(pos,ic);
  const n=new THREE.Vector3().subVectors(q,p).cross(new THREE.Vector3().subVectors(r,p)).normalize();
  parts.push(`facet normal ${n.x} ${n.y} ${n.z}\nouter loop\nvertex ${p.x} ${p.y} ${p.z}\nvertex ${q.x} ${q.y} ${q.z}\nvertex ${r.x} ${r.y} ${r.z}\nendloop\nendfacet\n`);
 }
 parts.push("endsolid "+name);
 return new Blob(parts,{type:"model/stl"});
}
const MESH_WELD_TOLERANCE=1e-5;
function meshTopologyStats(geometry){
 const p=geometry.getAttribute("position"),idx=geometry.index;
 if(!p)return {closed:false,components:0,boundaryEdges:0,nonManifoldEdges:0,badEdges:[]};
 // Prepared CSG meshes are indexed after mergeVertices(). Use those indices
 // as topology identity; do not merge distinct vertices again by rounded
 // coordinates. For unindexed input, use the same tolerance as mergeVertices.
 const key=i=>idx?String(i):[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v/MESH_WELD_TOLERANCE)).join(",");
 const point=k=>idx?(()=>{const i=Number(k);return [p.getX(i),p.getY(i),p.getZ(i)];})():k.split(",").map(v=>Number(v)*MESH_WELD_TOLERANCE);
 const count=idx?idx.count:p.count,faceCount=Math.floor(count/3),faceVertexIds=[];
 const edges=new Map();
 for(let f=0;f<faceCount;f++){
  const ids=[0,1,2].map(k=>idx?idx.getX(f*3+k):f*3+k),v=ids.map(key);faceVertexIds.push(ids);
  for(let e=0;e<3;e++){const a=v[e],b=v[(e+1)%3],edge=a<b?a+"|"+b:b+"|"+a;let list=edges.get(edge);if(!list)edges.set(edge,list=[]);list.push(f);}
 }
 const adjacency=Array.from({length:faceCount},()=>[]);
 let boundaryEdges=0,nonManifoldEdges=0;const badEdges=[];
 for(const [edge,faces] of edges){
  if(faces.length===1){
   boundaryEdges++;
   if(badEdges.length<12){
    const [a,b]=edge.split("|");
    const face=faces[0];
    badEdges.push({
     type:"open",a:point(a),b:point(b),faceCount:1,faces:[face],
     triangle:faceVertexIds[face].map(i=>[p.getX(i),p.getY(i),p.getZ(i)])
    });
   }
  }else if(faces.length!==2){
   nonManifoldEdges++;
   if(badEdges.length<12){
    const [a,b]=edge.split("|");
    const affected=faces.slice(0,8);
    badEdges.push({
     type:"non-manifold",a:point(a),b:point(b),faceCount:faces.length,faces:affected,
     triangles:affected.map(face=>({face,vertices:faceVertexIds[face].map(i=>[p.getX(i),p.getY(i),p.getZ(i)])}))
    });
   }
  }
  for(let i=1;i<faces.length;i++){adjacency[faces[0]].push(faces[i]);adjacency[faces[i]].push(faces[0]);}
 }
 const visited=new Uint8Array(faceCount);let components=0;
 for(let i=0;i<faceCount;i++)if(!visited[i]){components++;const stack=[i];visited[i]=1;while(stack.length){const f=stack.pop();for(const n of adjacency[f])if(!visited[n]){visited[n]=1;stack.push(n);}}}
 return {closed:boundaryEdges===0&&nonManifoldEdges===0,components,boundaryEdges,nonManifoldEdges,badEdges};
}
function orientMeshConsistently(geometry){
 const p=geometry.getAttribute("position"),idx=geometry.index;
 if(!p||!idx)throw new Error("Orientierungskorrektur: Es wird ein indiziertes Mesh benötigt.");
 const faceCount=Math.floor(idx.count/3),edgeMap=new Map();
 for(let f=0;f<faceCount;f++){
  const v=[idx.getX(3*f),idx.getX(3*f+1),idx.getX(3*f+2)];
  for(let e=0;e<3;e++){
   const a=v[e],b=v[(e+1)%3],lo=Math.min(a,b),hi=Math.max(a,b),key=lo+":"+hi,dir=a===lo?1:-1;
   let list=edgeMap.get(key);if(!list)edgeMap.set(key,list=[]);list.push({face:f,dir});
  }
 }
 const links=Array.from({length:faceCount},()=>[]);
 for(const [edge,list] of edgeMap){
  if(list.length!==2)throw new Error("Orientierungskorrektur abgebrochen: Mesh ist nicht geschlossen/manifold (Kante "+edge+").");
  const [a,b]=list,flip=a.dir===b.dir?1:0;
  links[a.face].push([b.face,flip]);links[b.face].push([a.face,flip]);
 }
 const flips=new Int8Array(faceCount);flips.fill(-1);
 for(let start=0;start<faceCount;start++)if(flips[start]===-1){
  flips[start]=0;const stack=[start];
  while(stack.length){const f=stack.pop();for(const [n,required] of links[f]){
   const value=flips[f]^required;
   if(flips[n]===-1){flips[n]=value;stack.push(n);}
   else if(flips[n]!==value)throw new Error("Orientierungskorrektur: widersprüchliche Flächenorientierung im Mesh.");
  }}
 }
 for(let f=0;f<faceCount;f++)if(flips[f]){const b=idx.getX(3*f+1),c=idx.getX(3*f+2);idx.setX(3*f+1,c);idx.setX(3*f+2,b);}
 idx.needsUpdate=true;
 let volume6=0;
 const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
 for(let f=0;f<faceCount;f++){
  a.fromBufferAttribute(p,idx.getX(3*f));b.fromBufferAttribute(p,idx.getX(3*f+1));c.fromBufferAttribute(p,idx.getX(3*f+2));
  volume6+=a.dot(new THREE.Vector3().crossVectors(b,c));
 }
 if(volume6<0)for(let f=0;f<faceCount;f++){const b=idx.getX(3*f+1),c=idx.getX(3*f+2);idx.setX(3*f+1,c);idx.setX(3*f+2,b);}
 idx.needsUpdate=true;geometry.computeVertexNormals();
 return {faces:faceCount,flippedFaces:flips.reduce((n,v)=>n+v,0),outward:volume6!==0};
}
function isClosedMesh(geometry){const s=meshTopologyStats(geometry);return s.closed&&s.components===1;}
function prepareCSGGeometry(geometry){
 if(!geometry?.getAttribute("position"))throw new Error("CSG: Positionsdaten fehlen.");
 // Topological welding must depend on XYZ only. Three.js mergeVertices()
 // hashes every present attribute; normals/UVs at hard edges otherwise keep
 // coincident seam vertices apart and create thousands of false boundary edges.
 const positionOnly=new THREE.BufferGeometry();
 positionOnly.setAttribute("position",geometry.getAttribute("position").clone());
 if(geometry.index)positionOnly.setIndex(geometry.index.clone());
 const welded=mergeVertices(positionOnly,MESH_WELD_TOLERANCE);
 positionOnly.dispose();
 const p=welded.getAttribute("position"),idx=welded.index;
 const kept=[],seen=new Set(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
 const count=idx?idx.count:p.count;
 for(let i=0;i+2<count;i+=3){
  const ia=idx?idx.getX(i):i,ib=idx?idx.getX(i+1):i+1,ic=idx?idx.getX(i+2):i+2;
  if(ia===ib||ib===ic||ic===ia)continue;
  a.fromBufferAttribute(p,ia);b.fromBufferAttribute(p,ib);c.fromBufferAttribute(p,ic);
  if(new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).lengthSq()<1e-16)continue;
  const key=[ia,ib,ic].sort((x,y)=>x-y).join(":");if(seen.has(key))continue;seen.add(key);
  kept.push(ia,ib,ic);
 }
 if(!kept.length){welded.dispose();throw new Error("CSG: Keine gültigen Dreiecke vorhanden.");}
 welded.setIndex(kept);welded.clearGroups();
 // Rebuild derived attributes after positional welding so they cannot affect topology.
 welded.computeVertexNormals();
 welded.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(p.count*2),2));
 welded.computeBoundingBox();welded.computeBoundingSphere();
 return welded;
}
function worldGeometry(mesh,penetration=0){
 const g=mesh.geometry.clone();
 if(penetration)g.translate(0,0,penetration);
 mesh.updateWorldMatrix(true,false);g.applyMatrix4(mesh.matrixWorld);
 const prepared=prepareCSGGeometry(g);g.dispose();return prepared;
}
function buildManufacturingGeometry(root){
 // Produce one true solid per fin: Boolean-union the fin shell with every
 // non-reference finbox component. Never discard disconnected output islands.
 root.updateWorldMatrix(true,true);
 const fin=worldGeometry(root),parts=[];
 const finStats=meshTopologyStats(fin);if(!finStats.closed||finStats.components!==1){fin.dispose();const edge=finStats.badEdges?.[0];throw new Error("STL-Export abgebrochen: Finnen-Eingangsgeometrie: "+finStats.components+" Komponenten, "+finStats.boundaryEdges+" offene Kanten, "+finStats.nonManifoldEdges+" nicht-manifold Kanten. Problemkante: "+(edge?JSON.stringify(edge):"keine Koordinaten verfügbar")+".");}
 // The Twin fix corrected winding after the Boolean operation. The Thruster
 // input STL revealed that some valid, watertight fin meshes already arrive
 // with inconsistent triangle winding. CSG needs consistently oriented
 // operands, so normalize the fin BEFORE the first union as well.
 orientMeshConsistently(fin);
 root.traverse(o=>{
  // A reference-only parent marks its entire subtree as display geometry.
  // This is essential for grouped overlays: the child meshes themselves are
  // ordinary THREE.Mesh objects but are not manufacturing components.
  let referenceOnly=false,parent=o;
  while(parent&&parent!==root){if(parent.userData?.referenceOnly){referenceOnly=true;break;}parent=parent.parent;}
  if(o.isMesh&&o!==root&&!referenceOnly&&!o.userData.referenceOnly&&o.geometry?.attributes?.position){
   const part=worldGeometry(o,.2);
   const partStats=meshTopologyStats(part);
   if(!partStats.closed||partStats.components!==1){
    const edgeText=partStats.badEdges?.length?JSON.stringify(partStats.badEdges):"keine Kantenkoordinaten verfügbar";
    const bounds=part.boundingBox?{min:part.boundingBox.min.toArray(),max:part.boundingBox.max.toArray()}:null;
    const objectPath=[];let node=o;while(node&&node!==root){objectPath.unshift({name:node.name,type:node.type,position:node.position?.toArray?.()});node=node.parent;}
    part.dispose();
    throw new Error("STL-Export abgebrochen: Finnenfuß-Eingangsteil ("+(o.name||o.type)+") ist vor der Boolean-Operation nicht geschlossen. Komponenten: "+partStats.components+"; offene Kanten: "+partStats.boundaryEdges+"; nicht-manifold Kanten: "+partStats.nonManifoldEdges+". Objektpfad: "+JSON.stringify(objectPath)+". Bounds: "+JSON.stringify(bounds)+". Problemkanten: "+edgeText);
   }
   orientMeshConsistently(part);
   parts.push(part);
  }
 });
 if(!parts.length)return fin;
 const evaluator=new Evaluator();evaluator.useGroups=false;evaluator.useCDTClipping=true;
 let result=new Brush(fin);result.updateMatrixWorld(true);
 try{
  for(const part of parts){
   const brush=new Brush(part);brush.updateMatrixWorld(true);
   const previous=result.geometry;
   result=evaluator.evaluate(result,brush,ADDITION);
   previous.dispose();
   const cleaned=prepareCSGGeometry(result.geometry);result.geometry.dispose();result.geometry=cleaned;
   // FCS1 has multiple tabs: normalize every intermediate result before it
   // becomes the operand of the next Boolean union.
   orientMeshConsistently(result.geometry);
   if(!isClosedMesh(result.geometry))throw new Error("STL-Export abgebrochen: Zwischenresultat der Finbox-Vereinigung ist nicht geschlossen/manifold.");
  }
  const output=prepareCSGGeometry(result.geometry);result.geometry.dispose();
  if(!isClosedMesh(output)){output.dispose();throw new Error("STL-Export abgebrochen: Finne und Fuß ergeben nach der Vereinigung keinen einzigen geschlossenen, zusammenhängenden Körper. Es wurden keine Fragmente entfernt.");}
  orientMeshConsistently(output);
  if(!isClosedMesh(output)){output.dispose();throw new Error("STL-Export abgebrochen: Die Flächenorientierung ließ sich nicht konsistent herstellen.");}
  return output;
 }finally{fin.dispose();parts.forEach(g=>g.dispose());}
}
const COMBINED_FIN_CLEARANCE=.5;
const QUAD_COMBINED_FIN_GAP=15;
function positionCombinedFinGeometries(geometries,setup,centerThickness){
 // Quad combined export: place the four complete fin solids sequentially on X.
 // Each next fin starts 15 mm after the previous fin's actual X bounding box.
 // This uses the complete solid (including its finbox), not nominal outline sizes.
 if(setup==="quad"){
  let nextMinX=null;
  return geometries.map(item=>{
   const geometry=item.geometry.clone();
   geometry.computeBoundingBox();
   const bounds=geometry.boundingBox;
   if(!bounds)throw new Error("Quad-Export: Bounding Box einer Finne konnte nicht bestimmt werden ("+item.name+").");
   const targetMinX=nextMinX===null?bounds.min.x:nextMinX;
   const shiftX=targetMinX-bounds.min.x;
   geometry.translate(shiftX,0,0);
   geometry.computeBoundingBox();
   nextMinX=geometry.boundingBox.max.x+QUAD_COMBINED_FIN_GAP;
   return {name:item.name,geometry};
  });
 }
 // Side fins are exported as mirrored copies around world Z=0. Move them
 // outwards far enough to leave room for a center fin plus 0.5 mm clearance
 // on each side. Individual STL files remain in their original positions.
 if(setup!=="twin"&&setup!=="thruster"&&setup!=="sidebites")return geometries.map(x=>({name:x.name,geometry:x.geometry.clone()}));
 const halfCenter=Math.max(0,Number(centerThickness)||0)/2;
 const offset=halfCenter+COMBINED_FIN_CLEARANCE;
 return geometries.map(item=>{
  const geometry=item.geometry.clone();
  if(item.name==="side-left"||item.name==="keel-left"||item.name==="sidebite-left")geometry.translate(0,0,offset);
  else if(item.name==="side-right"||item.name==="keel-right"||item.name==="sidebite-right")geometry.translate(0,0,-offset);
  return {name:item.name,geometry};
 });
}
function mergeExportGeometries(geometries){
 const positions=[];
 for(const g of geometries){const p=g.getAttribute("position"),idx=g.index,count=idx?idx.count:p.count;for(let i=0;i<count;i++){const j=idx?idx.getX(i):i;positions.push(p.getX(j),p.getY(j),p.getZ(j));}}
 const out=new THREE.BufferGeometry();out.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));out.computeVertexNormals();return out;
}
function mirrorGeometryZ(geometry){
 const g=geometry.clone();g.applyMatrix4(new THREE.Matrix4().makeScale(1,1,-1));
 const p=g.getAttribute("position"),idx=g.index;
 if(idx){for(let i=0;i+2<idx.count;i+=3){const b=idx.getX(i+1),c=idx.getX(i+2);idx.setX(i+1,c);idx.setX(i+2,b);}idx.needsUpdate=true;}
 else{for(let i=0;i+2<p.count;i+=3){const b=[p.getX(i+1),p.getY(i+1),p.getZ(i+1)],c=[p.getX(i+2),p.getY(i+2),p.getZ(i+2)];p.setXYZ(i+1,...c);p.setXYZ(i+2,...b);}p.needsUpdate=true;}
 g.computeVertexNormals();return g;
}
function exportVariantDefinitions(){
 if(state.setup==="thruster")return [{id:"side-left",label:"Sidefin links",setup:"thruster",finType:"side",mirror:true},{id:"side-right",label:"Sidefin rechts",setup:"thruster",finType:"side"},{id:"center",label:"Centerfin",setup:"thruster",finType:"center"}];
 if(state.setup==="twin")return [{id:"keel-left",label:"Keel links",setup:"twin",finType:"side",mirror:true},{id:"keel-right",label:"Keel rechts",setup:"twin",finType:"side"}];
 if(state.setup==="quad")return [{id:"front-left",label:"Frontfin links",setup:"quad",quadFin:"front",finType:"side",mirror:true},{id:"front-right",label:"Frontfin rechts",setup:"quad",quadFin:"front",finType:"side"},{id:"rear-left",label:"Rearfin links",setup:"quad",quadFin:"rear",finType:"side",mirror:true},{id:"rear-right",label:"Rearfin rechts",setup:"quad",quadFin:"rear",finType:"side"}];
 if(state.setup==="sidebites")return [{id:"sidebite-left",label:"Sidebite links",setup:"sidebites",finType:"side",template:state.template,mirror:true},{id:"sidebite-right",label:"Sidebite rechts",setup:"sidebites",finType:"side",template:state.template}];
 return [{id:"single",label:"Singlefin · "+(state.template==="fin15"?"Fin 15":"Fin 7"),setup:"single",finType:"center",template:state.template}];
}
function renderExportFinList(){
 const host=$("export-fin-list");if(!host)return;
 const defs=exportVariantDefinitions();
 host.innerHTML=defs.map(d=>`<label class="export-fin-option"><input type="checkbox" name="export-fin" value="${d.id}" checked><span>${d.label}</span></label>`).join("");
}
function captureExportRuntime(){
 return {state:cloneData(state),outlinePoints:cloneData(outlinePoints),foilSpline:cloneData(foilSpline),frontSpline:cloneData(frontSpline),importedOutline:cloneData(importedOutline),importedAspect,quadFin,quadRatio,quadMode,quadBoxBase,quadBoxes:cloneData(quadBoxes),quadBoxPositions:cloneData(quadBoxPositions),storage:localStorage.getItem(DESIGN_STORAGE_KEY)};
}
function restoreExportRuntime(snap){
 state=cloneData(snap.state);outlinePoints=cloneData(snap.outlinePoints);foilSpline=cloneData(snap.foilSpline);frontSpline=cloneData(snap.frontSpline);importedOutline=cloneData(snap.importedOutline);importedAspect=snap.importedAspect;quadFin=snap.quadFin;quadRatio=snap.quadRatio;quadMode=snap.quadMode;quadBoxBase=snap.quadBoxBase;quadBoxes=cloneData(snap.quadBoxes)||{front:"futures",rear:"futures-half"};quadBoxPositions=cloneData(snap.quadBoxPositions)||{front:{basePosition:35,baseLateral:0},rear:{basePosition:35,baseLateral:0}};
 if(snap.storage===null)localStorage.removeItem(DESIGN_STORAGE_KEY);else localStorage.setItem(DESIGN_STORAGE_KEY,snap.storage);
 restoreControlsFromState();update();
}
function loadExportVariant(def){
 let ok=false;
 if(def.setup==="quad"){
  quadFin=def.quadFin;
  ok=restoreDesign("quad","side");
  if(!ok&&def.quadFin==="rear"&&quadMode==="proportional")ok=deriveQuadRear();
  if(!ok&&def.quadFin==="front")startFreshSetup("quad");
  if(!ok&&def.quadFin==="rear")throw new Error("Quad-Reargeometrie fehlt. Bitte zuerst die Frontfinne im Quad-Setup speichern.");
  state.box=quadBoxes[def.quadFin]||"futures";
 }else if(def.setup==="thruster"){
  // Both Thruster fins share the Sidefin's outline and dimensions.
  // The Centerfin is derived from that same geometry; only its foil becomes symmetric.
  ok=restoreDesign("thruster","side");
  if(!ok)startFreshSetup("thruster");
  state.finType=def.finType;
  state.foilType=def.finType==="center"?"symmetric":"flat";
 }else if(def.setup==="twin"){
  ok=restoreDesign("twin","side");
  if(!ok)startFreshSetup("twin");
  state.setup="twin";state.finType="side";state.template="fin25";state.foilType="flat";
  if(!ok||!outlinePoints){outlinePoints=defaultOutline();frontSpline=null;importedOutline=null;importedAspect=1;templateValues();}
 }else if(def.setup==="sidebites"){
  state.template=def.template||state.template||"fin37";
  ok=restoreDesign("sidebites","side");
  if(!ok)startFreshSetup("sidebites");
  state.setup="sidebites";state.finType="side";state.template=def.template||state.template||"fin37";state.foilType="flat";
  if(!ok||!outlinePoints){outlinePoints=defaultOutline();frontSpline=null;importedOutline=null;importedAspect=1;templateValues();}
 }else{
  state.template=def.template==="fin15"?"fin15":"fin7";
  ok=restoreDesign("single","center");
  if(!ok)startFreshSetup("single");
  state.template=def.template==="fin15"?"fin15":"fin7";
  state.foilType="symmetric";
  if(!ok||!outlinePoints){outlinePoints=defaultOutline();frontSpline=null;importedOutline=null;importedAspect=1;}
  templateValues();
 }
 enforceSetupRules();if(def.setup==="single")state.template=def.template||state.template;
 $("setup").value=state.setup;$("finType").value=state.finType;$("box").value=state.box;$("template").value=state.template;update();
}
function outlineSVGBlob(){
 const p=outline(),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),minX=Math.min(...xs),minY=Math.min(...ys),w=Math.max(...xs)-minX,h=Math.max(...ys)-minY;
 const d=p.map((q,i)=>(i?"L":"M")+(q[0]-minX).toFixed(3)+","+(h-(q[1]-minY)).toFixed(3)).join(" ")+" Z";
 return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${h.toFixed(2)}mm" viewBox="0 0 ${w.toFixed(3)} ${h.toFixed(3)}"><path d="${d}" fill="none" stroke="black" stroke-width="0.5"/></svg>`],{type:"image/svg+xml"});
}
function outlineDXFBlob(){
 const p=outline(),rows=["0","SECTION","2","ENTITIES","0","LWPOLYLINE","8","FIN_OUTLINE","90",String(p.length),"70","1"];
 p.forEach(([x,y])=>rows.push("10",x.toFixed(3),"20",y.toFixed(3)));rows.push("0","ENDSEC","0","EOF");
 return new Blob([rows.join("\n")],{type:"application/dxf"});
}
async function runManufacturingExport(){
 const status=$("export-status"),button=$("export-download"),selected=[...document.querySelectorAll('input[name="export-fin"]:checked')].map(x=>x.value);
 if(!selected.length){status.textContent="Bitte mindestens eine Finne auswählen.";return;}
 const defs=exportVariantDefinitions().filter(d=>selected.includes(d.id)),format=$("export-format").value,scope=document.querySelector('input[name="export-scope"]:checked')?.value||"individual";
 button.disabled=true;status.textContent="Geometrien werden vorbereitet …";
 saveDesign();
 const saved=captureExportRuntime(),files=[],geometries=[],validation=[];
 try{
  for(const def of defs){
   // Twin has one editable fin geometry shared by left/right exports.
   // Keep the live editor state: reloading the saved Fin 25 preset here can
   // replace the user's current unsaved/custom outline with the canonical template.
   if(!(def.setup==="twin"&&saved.state.setup==="twin"))loadExportVariant(def);
   let blob,geometry=null;
   if(format==="stl"){
    geometry=buildManufacturingGeometry(finMesh);
    if(def.mirror){const mirrored=mirrorGeometryZ(geometry);geometry.dispose();geometry=mirrored;}
    const closed=isClosedMesh(geometry);validation.push(def.label+": "+(closed?"geschlossen":"Mehrteilige Mesh-Hülle – CAM/Slicer-Prüfung erforderlich"));
    geometries.push({name:def.id,geometry});
    blob=geometryToSTL(geometry,def.id);
   }else if(format==="svg")blob=outlineSVGBlob();
   else if(format==="dxf")blob=outlineDXFBlob();
   else blob=new Blob([JSON.stringify({format:"FINLAB_PROJECT",version:1,state,outlinePoints,foilSpline,frontSpline,referenceImage,referenceCalibration,referenceOrientation,referenceVisible,referenceOpacity},null,2)],{type:"application/json"});
   files.push({name:"FINLAB-"+def.id+"."+format,blob});
  }
  const zip=new JSZip();
  if(scope==="individual"||scope==="both")for(const f of files)zip.file(f.name,f.blob);
  if(scope==="combined"||scope==="both"){
   if(format==="stl"){
    const positioned=positionCombinedFinGeometries(geometries,saved.state.setup,saved.state.thickness);
    try{
     const combined=mergeExportGeometries(positioned.map(x=>x.geometry));
     const combinedStats=meshTopologyStats(combined);
     const expectedComponents=saved.state.setup==="thruster"?3:(saved.state.setup==="twin"||saved.state.setup==="sidebites")?2:geometries.length;
     if(!combinedStats.closed||combinedStats.components!==expectedComponents){
      combined.dispose();
      throw new Error("Kombinierter STL-Export: erwartet "+expectedComponents+" geschlossene Körper, gefunden "+combinedStats.components+"; offene Kanten: "+combinedStats.boundaryEdges+", nicht-manifold Kanten: "+combinedStats.nonManifoldEdges+".");
     }
     zip.file("FINLAB-"+state.setup+"-gesamt.stl",geometryToSTL(combined,"FINLAB-"+state.setup));
     combined.dispose();
    }finally{positioned.forEach(x=>x.geometry.dispose());}
   }else if(format==="json"){
    zip.file("FINLAB-"+state.setup+"-gesamt.json",new Blob([JSON.stringify({format:"FINLAB_ASSEMBLY",setup:state.setup,files:files.map(f=>f.name)},null,2)],{type:"application/json"}));
   }else{
    // A single 2D outline cannot represent multiple independent fins without ambiguity.
    for(const f of files)zip.file(f.name,f.blob);
   }
  }
  zip.file("README.txt",["FINLAB Export","Setup: "+saved.state.setup,"Format: "+format.toUpperCase(),"Hinweis: STL-Meshes vor Fertigung im CAM-System prüfen.","Topologieprüfung:",...validation].join("\n"));
  const blob=await zip.generateAsync({type:"blob",compression:"DEFLATE",compressionOptions:{level:6}});
  download("FINLAB-"+saved.state.setup+"-Export.zip",blob);
  status.textContent="ZIP erstellt: "+files.length+" Finnen. "+(validation.length?validation.join(" · "):"");
 }catch(err){console.error("FINLAB export:",err);status.textContent="Export fehlgeschlagen: "+(err?.message||err);}
 finally{geometries.forEach(x=>x.geometry.dispose());restoreExportRuntime(saved);button.disabled=false;}
}
function exportSVG(){const p=outline(),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),minX=Math.min(...xs),minY=Math.min(...ys),w=Math.max(...xs)-minX,h=Math.max(...ys)-minY;const d=p.map((q,i)=>(i?"L":"M")+(q[0]-minX).toFixed(3)+","+(h-(q[1]-minY)).toFixed(3)).join(" ")+" Z";const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${h.toFixed(2)}mm" viewBox="0 0 ${w.toFixed(3)} ${h.toFixed(3)}"><path d="${d}" fill="none" stroke="black" stroke-width="0.5"/></svg>`;download("finlab-outline.svg",new Blob([svg],{type:"image/svg+xml"}));}
function exportDXF(){const p=outline();const rows=["0","SECTION","2","ENTITIES","0","LWPOLYLINE","8","FIN_OUTLINE","90",String(p.length),"70","1"];p.forEach(([x,y])=>rows.push("10",x.toFixed(3),"20",y.toFixed(3)));rows.push("0","ENDSEC","0","EOF");download("finlab-outline.dxf",new Blob([rows.join("\n")],{type:"application/dxf"}));}
async function loadProject(file){
 const data=JSON.parse(await file.text());const saved=data.state||data;
 const allowed={finType:["center","side"],setup:["thruster","single","twin","quad","sidebites"],box:["futures","futures-half","fcs1","usbox","none"],template:["fin37","fin25","fin7","fin15","fin21","fin20","custom"],foilType:["symmetric","flat","concave"]};
 for(const [key,values] of Object.entries(allowed)){if(saved[key]!==undefined){if(!values.includes(saved[key]))throw new Error("Ungültiger Projektwert: "+key);state[key]=saved[key];}}
 for(const [key,,min,max] of definitions.concat(foilDefs)){if(saved[key]!==undefined){const n=Number(saved[key]);if(!Number.isFinite(n))throw new Error("Ungültiger Zahlenwert: "+key);state[key]=Math.max(min,Math.min(max,n));}}
 for(const key of ["basePosition","baseLateral"]){if(saved[key]!==undefined){const n=Number(saved[key]);if(!Number.isFinite(n))throw new Error("Ungültiger Basiswert: "+key);state[key]=key==="basePosition"?Math.max(0,Math.min(100,n)):Math.max(-5,Math.min(5,n));}}
 for(const [key,min,max,def] of [["keelBevelCut",0,200,52.1659],["keelBevelHeight",0,50,12]]){const n=Number(saved[key]??def);if(!Number.isFinite(n))throw new Error("Ungültiger Wert: "+key);state[key]=Math.max(min,Math.min(max,n));}
 const validSpline=s=>Array.isArray(s)&&s.length>0&&s.every(seg=>Array.isArray(seg)&&seg.length===4&&seg.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)));
 if(data.outlinePoints){const p=data.outlinePoints;if(p.segments&&validSpline(p.segments)){outlinePoints=p;if(["fin37","fin25","fin7","fin15"].includes(state.template)&&p.coordinateConvention!==(state.template==="fin37"?"fin37-native-pdf-leading-edge-origin-v13":state.template==="fin25"?"fin25-rootchord-projection-bevel-v13":"leading-edge-origin-positive-x-v7"))outlinePoints=defaultOutline();else migrateOutlineToCanonical(outlinePoints,state.template);}else if(Array.isArray(p.lead)&&Array.isArray(p.trail)&&p.lead.length>=3&&p.lead.length===p.trail.length&&[...p.lead,...p.trail].every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite)))outlinePoints=p;else throw new Error("Ungültige Outline im Projekt.");}else outlinePoints=null;
  if(state.setup==="twin"&&state.template==="fin25"&&outlinePoints?.base)state.base=outlinePoints.base;
 if(data.foilSpline){if(!validSpline(data.foilSpline))throw new Error("Ungültiges Foil-Profil.");foilSpline=data.foilSpline;}
 frontSpline=data.frontSpline===null?null:data.frontSpline? (validSpline(data.frontSpline)?data.frontSpline:(()=>{throw new Error("Ungültiger Dickenverlauf.");})()):null;referenceImage=typeof data.referenceImage==="string"?data.referenceImage:null;referenceCalibration=data.referenceCalibration&&Array.isArray(data.referenceCalibration.matrix)?data.referenceCalibration:null;referenceOrientation=Array.isArray(data.referenceOrientation)&&data.referenceOrientation.length===6?data.referenceOrientation:[1,0,0,1,0,0];referenceVisible=data.referenceVisible!==false;referenceOpacity=Number.isFinite(data.referenceOpacity)?Math.max(.05,Math.min(1,data.referenceOpacity)):.45;syncReferenceImage();
 $("finType").value=state.finType;$("setup").value=state.setup;$("box").value=state.box;$("foilType").value=state.foilType;$("template").value=state.template;$("base-position").value=fmtNum(state.basePosition??35);$("base-lateral").value=fmtNum(state.baseLateral??0);
 $("base-position-out").textContent=fmtNum(state.basePosition??35)+"%";$("base-lateral-out").textContent=fmtNum(state.baseLateral??0)+" mm";syncInputs();$("outline-status").textContent="Projekt geladen: "+file.name;update();
}
$("project-file").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;try{await loadProject(file);}catch(err){$("outline-status").textContent="Projekt konnte nicht geladen werden: "+err.message;}});
$("outline-file").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;try{await importOutline(file);}catch(err){$("outline-status").textContent="Import fehlgeschlagen: "+err.message;}});
$("clear-outline").addEventListener("click",()=>{importedOutline=null;importedAspect=1;outlinePoints=null;frontSpline=null;$("outline-file").value="";$("outline-status").textContent="Standard-Outline aktiv";update();});
renderExportFinList();
$("setup").addEventListener("change",renderExportFinList);
$("template").addEventListener("change",()=>{if(state.setup==="single"||state.setup==="sidebites")renderExportFinList();});
$("export-format").addEventListener("change",()=>{
 const restricted=$("export-format").value!=="stl";
 document.querySelectorAll('input[name="export-scope"]').forEach(r=>{r.disabled=restricted;if(restricted&&r.value!=="individual"&&r.checked)r.checked=false;});
});
$("export-download").addEventListener("click",runManufacturingExport);
$("reset-keel-bevel").addEventListener("click",()=>{if(state.setup!=="twin"||state.template!=="fin25")return;state.keelBevelCut=keelBevelDefaults.cut;state.keelBevelHeight=keelBevelDefaults.height;syncKeelBevelControls();update();});
for(const [key,id] of [["keelBevelCut","keel-bevel-cut"],["keelBevelHeight","keel-bevel-height"]]){const range=$(id),number=$(id+"-value");range.addEventListener("input",()=>applyKeelBevelValue(key,range.value));range.addEventListener("change",()=>update());number.addEventListener("input",()=>{if(number.value!=="")applyKeelBevelValue(key,parseLength(number.value));});number.addEventListener("change",()=>{if(number.value==="")number.value=fmtLength(state[key]);applyKeelBevelValue(key,parseLength(number.value));update();});}
$("reset").addEventListener("click",()=>{
 state.keelBevelCut=keelBevelDefaults.cut;state.keelBevelHeight=keelBevelDefaults.height;
 importedOutline=null;importedAspect=1;outlinePoints=null;frontSpline=null;
 foilSpline=[[[0,0],[.10,.34],[.22,.86],[.38,1]],[[.38,1],[.58,1],[.84,.28],[1,0]]];
 state.basePosition=35;state.baseLateral=0;
 $("base-position").value=35;$("base-position-value").value=fmtNum(35);$("base-position-out").textContent="35%";
 $("base-lateral").value=0;$("base-lateral-value").value=fmtNum(0);$("base-lateral-out").textContent="0 mm";
 $("base-position-controls").hidden=true;$("base-position-toggle").textContent="Position anpassen";
 $("outline-file").value="";$("outline-status").textContent="Standard-Outline aktiv";
 frontSelection=null;frontDrag=null;foilSelection=null;foilDrag=null;selectedPoint=null;dragPoint=null;
 const resetTemplate=state.setup==="single"?(state.template==="fin15"?"fin15":"fin7"):state.setup==="twin"?"fin25":state.setup==="sidebites"?(["fin37","fin21","fin20"].includes(state.template)?state.template:"fin37"):"fin37";
 Object.assign(state,{...presets[state.finType],template:resetTemplate,foilType:state.setup==="single"||state.finType==="center"?"symmetric":"flat"});
 enforceSetupRules();
 $("template").value=state.template;$("foilType").value=state.foilType;
 // Resolve the canonical template dimensions BEFORE storing the front-fin snapshot.
 templateValues();
 if(state.setup==="quad"){
  // A full Quad reset restores both the rear-size ratio and its derivation mode.
  quadRatio=.75;quadMode="proportional";
  if(quadFin==="rear"){
   const all=JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)||"{}");
   all["quad:front"]={geometrySchemaVersion:13,state:cloneData(state),outlinePoints:cloneData(outlinePoints),foilSpline:cloneData(foilSpline),frontSpline:cloneData(frontSpline),importedOutline:cloneData(importedOutline),importedAspect};
   all._quad={ratio:quadRatio,mode:quadMode};
   localStorage.setItem(DESIGN_STORAGE_KEY,JSON.stringify(all));
   deriveQuadRear();
   // Keep the rear role active; do not call templateValues() again here.
  }
 }
 restoreControlsFromState();syncInputs();syncQuadControls();update();saveDesign();
});
bindOutlineEditor();syncOutlineEditorMode();bindProfileEditors();bindPointKeyboard();bindReferenceImage();bindSettings();configureAutosaveInterval();prepareSetupEntry(initialSetup);const initialDesignRestored=restoreDesign(initialSetup,initialSetup==="single"?"center":"side");if(!initialDesignRestored){outlinePoints=defaultOutline();templateValues();}if(isOutlineFreeformSupported())outlineFixedViewTransform=null;if(params.get("test")==="usbox"){state.setup="single";state.finType="center";state.template="fin7";state.box="usbox";state.basePosition=35;outlinePoints=null;importedOutline=null;}enforceSetupRules();restoreControlsFromState();if((state.template!=="custom"||state.setup==="sidebites")&&!outlinePoints)templateValues();buildControls();bindSamplingControls();init3d();update();if(initialSetup==="sidebites")saveDesign();refreshHistoryButtons();requestAnimationFrame(()=>applyViewLayout(document.querySelector(".tab.active")?.dataset.tab||"shape"));