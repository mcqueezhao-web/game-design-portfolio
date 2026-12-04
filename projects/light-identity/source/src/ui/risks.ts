import type {CardDefinition} from '../core/types.js';
export function riskInfo(d:CardDefinition):{timing:string;text:string}|null {
 if(d.arrival==='threat')return {timing:'登场风险',text:`随机使周围至多${d.arrivalCount}名未受保护人物变为威胁；未知身份不揭露。`};
 if(d.timing==='continuous')return {timing:'持续风险',text:d.description};
 return null;
}
