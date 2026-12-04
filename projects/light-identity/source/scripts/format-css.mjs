import { readFile,writeFile } from 'node:fs/promises';
const path='src/ui/styles.css';
const input=await readFile(path,'utf8');
let depth=0,quote=null,paren=0,line='';const output=[];
const flush=()=>{if(line.trim())output.push('  '.repeat(depth)+line.trim());line='';};
for(const char of input){
  if(quote){line+=char;if(char===quote)quote=null;}
  else if(char==='"'||char==="'"){quote=char;line+=char;}
  else if(char==='('){paren++;line+=char;}
  else if(char===')'){paren--;line+=char;}
  else if(char==='{'&&paren===0){line+=' {';flush();depth++;}
  else if(char==='}'&&paren===0){flush();depth--;output.push('  '.repeat(depth)+'}');}
  else if(char===';'&&paren===0){line+=';';flush();}
  else line+=char;
}
flush();await writeFile(path,output.join('\n')+'\n');
