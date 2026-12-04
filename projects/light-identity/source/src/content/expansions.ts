// Unavailable entries are honest placeholders, never silently enable rules.
export const expansions = [
  {id:'base',name:'基础牌组',available:true,required:true},
  {id:'identities',name:'特殊身份扩展',available:false,required:false},
  {id:'moon-events',name:'月相与事件扩展',available:false,required:false},
  {id:'story',name:'剧情对话扩展',available:false,required:false},
];
