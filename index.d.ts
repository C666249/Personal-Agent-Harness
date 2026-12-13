/** Node 24 public CommonJS API; runtime validation remains authoritative. */
export type Json = null | boolean | number | string | Json[] | { [name:string]: Json };
type Obj = Record<string, unknown>;
type MaybePromise<T> = T | Promise<T>;
type Scope = {scope:string; actor:string};
type Cursor = {after:string|null; limit:number};
export type ObjectSchema = {type:'object'; properties:Record<string,Schema>; required?:string[]; additionalProperties:false};
export type Schema = ObjectSchema | {type:'array'; items:Schema; minItems?:number; maxItems?:number}
  | {type:'integer'|'number'; minimum?:number; maximum?:number; exclusiveMinimum?:number; exclusiveMaximum?:number; enum?:number[]}
  | {type:'string'; minLength?:number; maxLength?:number; enum?:string[]} | {type:'boolean'; enum?:boolean[]};
export function object(properties?:Record<string,Schema>, required?:string[]):ObjectSchema;
export const string: {type:'string';minLength:number;maxLength:number};
export function validate<T>(value:T,schema:Schema):T;
export interface StoragePort {
  read(key:string):{value:unknown;rev:number};
  put(key:string,value:unknown,expected:number):number;
  taskIds(options:Scope & Cursor):string[];
  atomic<T>(fn:()=>T):T;
}
export class Store implements StoragePort {
  constructor(path?:string);
  read(key:string):{value:unknown;rev:number};
  put(key:string,value:unknown,expected:number):number;
  taskIds(options:Scope & Cursor):string[];
  atomic<T>(fn:()=>T):T; close():void;
}
export interface Effect extends Obj {id:string; tool:string; after?:string[]}
export interface Task {
  session:string; goal:string; effects:Effect[]; constraints?:Obj; permissions?:string[]; readOnly?:boolean;
}
export interface Event {at:number;task:string;seq:number;type:string;status:string;effect?:string;tool?:string;reason?:string}
export interface Cost {requests:number;tools:number;bytes:number;knownTokens:number;missingUsage:number}
export interface State extends Required<Task> {
  id:string;actor:string;revision:number;status:string;formatVersion:1;goalState:string;
  done:Receipt[];events:Event[];inflight:Receipt|null;cost:Cost;
}
export type Kind='single'|'multi'|'time'|'text'|'confirm'|'continue'|'undo'|'file'|'plan'|'progress'|'result';
export interface Panel {kind:Kind;title:string;choices?:{id:string;label:string}[]}
export interface Binding {id:string;actor:string;task:string;revision:number;effect:string}
export interface Card extends Required<Panel>, Binding {version:1;expires:number;phase:string;interactive:boolean}
export type UserEvent=Binding & ({cancel:true}|{value:string|string[]|true});
export interface View {
  task:string;revision:number;style:'plan'|'trace';status:string;goalState:string;
  verified:string[];missing:string[];unknown:string|null;card:Card|null;events:Event[];cost:Cost;
}
export interface RequestContext {
  actor:string;task:string;goal:string;constraints:Obj;effect:Effect;args:Obj;
  verified:Receipt[];selection?:string|string[]|boolean;
}
export interface Receipt {
  actor:string;task:string;effect:string;tool:string;op:string;entity:string;args:Obj;
  prepared:Obj & {entity:string};undoOp?:string;undone?:boolean;invalid?:boolean;at?:number;rev?:number;
}
type Refusal={error:string}|{panel:Panel};
export interface Actions {
  prepare(context:RequestContext):Refusal|(Obj & {entity:string});
  execute(entry:Receipt,signal:AbortSignal):MaybePromise<Obj & {entity:string}>;
  verify(entry:Receipt):boolean;
  idempotency?:'operation';reconcile?(entry:Receipt):boolean;
  undo?(entry:Receipt,signal?:AbortSignal):MaybePromise<boolean>;
  verifyUndo?(entry:Receipt,signal?:AbortSignal):MaybePromise<boolean>;
}
export interface Tool extends Actions {
  name:string;description:string;access:'read'|'write';permission:string;risk:'low'|'high';
  parameters:ObjectSchema;result:ObjectSchema;confirm:boolean;cancellable:boolean;
  interactive?:boolean;recoverable:string[];available(c:{actor:string;effect:Effect;task:string}):boolean;
  revision?(entry:Receipt):number;project?(result:Obj):unknown;
}
export class Registry {add(tool:Tool):this;get(name:string):Tool;offer(task:State,ready:Effect[]):NativeTool[]}
type RecordGoal={entity:string;effect:string;tool:string;expected:Json};
export function records(options:Scope & {store:StoragePort}):{
  get(id:string):{value:Json;rev:number};edit(id:string,value:Json,rev?:number):number;
  write(resolve:(ctx:RequestContext)=>Refusal|{entity:string;expected:Json;create?:boolean;preview?:string}):Required<Actions>;
  exactGoal(goals:RecordGoal[]):(task:State)=>boolean;
};
export interface NativeTool {type:'function';function:{name:string;description:string;parameters:ObjectSchema}}
export interface NativeCall {id:string;type:'function';function:{name:string;arguments:string}}
export interface Message {role:'system'|'user'|'assistant'|'tool';content:string|null;tool_calls?:NativeCall[];tool_call_id?:string}
type Exchange = {messages:Message[];tools:NativeTool[];signal?:AbortSignal;charge?:(bytes:number)=>void};
type Reply = {message:Message;tokens:number|null};
export interface Model {key:string;exchange(request:Exchange):Promise<Reply>}
export type Profile={stream:boolean;requireDone:boolean;echo:boolean;tools:boolean;thinking?:'disabled'};
type Profiles=Readonly<Record<string,Readonly<Profile>>>;
export namespace chat {
  const profiles:Profiles;
  function createProfiles(extra:Record<string,Profile>):Profiles;
  function adapter(options:{provider:string;model:string;route:string;profiles?:Profiles;limit?:number;
    send:(request:{model:string;messages:Message[];stream:boolean;max_tokens:number;tools?:NativeTool[];tool_choice?:'auto'},
      options:{signal?:AbortSignal})=>MaybePromise<Response>}):Model;
  function decode(response:Response,name:string,options?:{profiles?:Profiles;limit?:number}):Promise<Reply>;
  function probe(model:Model,options?:{signal?:AbortSignal}):Promise<{key:string;verified:'roundtrip_only';requests:2;tokens:number|null}>;
  function parse(text:string):unknown;
  function pair(message:Message,results:{id:string;value:Obj}[]):Message[];
}
export namespace ui {
  const inputKinds:Kind[],displayKinds:Kind[];
  function create(input:Panel & Omit<Binding,'id'> & {expires:number}):Omit<Card,'interactive'>;
  function present(input:Omit<Card,'interactive'>,now?:number,history?:boolean):Card;
  function answer(input:Card,event:UserEvent,now?:number):{phase:string;value?:unknown};
  function project(s:State,history?:boolean,now?:number):View;
}
type Signal={signal?:AbortSignal};
export interface EngineOptions extends Scope {
  store:StoragePort;registry:Registry;model:Model;clock?:()=>number;panelTtlMs?:number;
  authorize:(ctx:RequestContext|Receipt|{task:string;actor:string;id:string},permission:string)=>boolean;
  assess:(task:State)=>boolean|'review';expand?:(task:State,entry:Receipt)=>Effect[];
  references?:(task:State)=>Obj;onEvent?:(event:Event)=>void;
  limits?:Partial<Record<'requests'|'tools'|'tokens'|'bytes'|'ms'|'context',number>>;
}
export interface Reference {actor:string;session:string;id:string;task:string;effect:string;verified:true;at:number;rev:number;expires:number}
export class Engine {
  constructor(options:EngineOptions);
  start(input:Task):string;
  planTask(input:Omit<Task,'effects'>,options:Signal & {tools:string[];accept:(draft:Effect[])=>Effect[]|null}):Promise<string>;
  inspectFile(task:string,options:Signal & {memory:Memory;id:string;token:string}):Promise<{id:string;revision:number;text:string}>;
  listTasks(options?:Partial<Cursor>):{items:{id:string;session:string;status:string;revision:number;formatVersion:1;at:number;hasPendingWrite:boolean}[];next:string|null};
  view(task:string,options?:{history?:boolean}):View;referencesFor(task:string):Reference[];
  run(task:string,options?:Signal & {event?:UserEvent;continuePartial?:boolean}):Promise<View>;
  reconcile(task:string):View;
  undo(task:string,effect:string):View;
  undoMany(task:string,effects:string[],options?:Signal):Promise<{view:View;undone:string[];pending:string[];reason:string|null}>;
  reconcileUndo(task:string,options?:Signal):Promise<View>;
}
type Semantic=(q:string,text:string)=>number;
type Note={id:string;body:string;kind:'preference'|'inference'|'project'|'experience'|'file'|'short';source:string;expires?:number|null};
type StoredNote=Note & {rev:number;at:number;deleted:boolean};
export class Memory {
  constructor(store:StoragePort,options:Scope & {permissions?:('read'|'write'|'export')[];clock?:()=>number;automatic?:boolean});
  read(id:string):StoredNote;versions(id:string):Omit<StoredNote,'body'>[];
  edit(input:Note & {expected:number;deleted?:boolean}):number;delete(id:string,expected:number):number;
  search(queries:string[],options?:{auto?:boolean;semantic?:Semantic}):{id:string;score:number;kind:string;source:string;rev:number}[];
  permit(input:{task:string;id:string;ttl?:number}):string;
  consume(token:string,input:{task:string;id:string}):{id:string;revision:number;source:string;body:string;complete:true};
  revoke(task:string):void;
}
export function rank<T extends {id:string;text:string}>(queries:string[],rows:T[],semantic?:Semantic):(Omit<T,'text'> & {score:number})[];
export function locate(options:{actor:string;session:string;receipts:Reference[];now?:number;queries?:string[];semantic?:Semantic;
  read:(id:string)=>{actor:string;id:string;rev:number;title:string;deleted?:boolean}|null|undefined}):
  {choices:{id:string;rev:number;text?:string;score?:number}[];needsChoice:boolean};
