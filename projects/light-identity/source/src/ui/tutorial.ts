/** Content-free framework. Future authored steps plug in without changing the game engine. */
export interface TutorialStep {id:string;selector:string;text:string;lockOthers?:boolean;waitForAction?:string;}
export class TutorialController {
 private steps:TutorialStep[]=[];private index=0;private layer:HTMLElement|null=null;private highlighted:Element|null=null;private done=new Set<string>();
 private guard=(event:Event):void=>{
  const step=this.steps[this.index];if(!step?.lockOthers)return;
  if(event instanceof KeyboardEvent&&event.key==='Escape'){this.stop();return;}
  const node=event.target as Node;
  if(!this.layer?.contains(node)&&!this.highlighted?.contains(node)){event.preventDefault();event.stopImmediatePropagation();}
 };
 start(steps:TutorialStep[]):void {this.stop();this.steps=steps;this.index=0;this.done.clear();for(const type of ['click','pointerdown','keydown'])document.addEventListener(type,this.guard,true);this.show();}
 notify(action:string):void {const step=this.steps[this.index];if(step?.waitForAction===action){this.done.add(step.id);this.next();}}
 next():void {const step=this.steps[this.index];if(step?.waitForAction&&!this.done.has(step.id))return;this.index++;this.show();}
 back():void {this.index=Math.max(0,this.index-1);this.show();}
 stop():void {for(const type of ['click','pointerdown','keydown'])document.removeEventListener(type,this.guard,true);this.layer?.remove();this.layer=null;this.highlighted?.classList.remove('tutorial-focus');this.highlighted=null;this.steps=[];}
 refresh():void {if(this.steps.length)this.show();}
 private show():void {
  this.layer?.remove();this.highlighted?.classList.remove('tutorial-focus');
  const step=this.steps[this.index];if(!step){this.stop();return;}
  const target=document.querySelector<HTMLElement>(step.selector);this.highlighted=target??null;target?.classList.add('tutorial-focus');
  const layer=document.createElement('div');layer.className='tutorial-layer';
  if(step.lockOthers&&target){const b=target.getBoundingClientRect();
   for(const [x,y,w,h] of [[0,0,innerWidth,b.top],[0,b.bottom,innerWidth,innerHeight-b.bottom],[0,b.top,b.left,b.height],[b.right,b.top,innerWidth-b.right,b.height]]){
    const blocker=document.createElement('div');blocker.className='tutorial-blocker';Object.assign(blocker.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});layer.append(blocker);
   }
  }
  const panel=document.createElement('section');panel.className='tutorial-panel';panel.setAttribute('role','dialog');
  const text=document.createElement('p');text.textContent=step.text;panel.append(text);
  for(const [label,action] of [['Back',()=>this.back()],['Next',()=>this.next()],['Skip / ×',()=>this.stop()]] as const){const b=document.createElement('button');b.textContent=label;b.onclick=action;if(label==='Next'&&step.waitForAction&&!this.done.has(step.id))b.disabled=true;panel.append(b);}
  layer.append(panel);document.body.append(layer);this.layer=layer;
 }
}
