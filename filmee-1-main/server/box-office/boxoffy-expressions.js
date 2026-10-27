// Interpret only declarative numeric expressions. Source JavaScript is never
// executed: no statements, computed properties, arguments, mutation or globals.
export function sourceExpressions(declarations,functions,bindings={}){
 let budget=10000;
 const active=new Set();
 const check=ok=>{if(!ok)throw Object.assign(new Error('Unsupported source expression'),{code:'parser_boxoffy_expression_changed'});};
 const numeric=value=>{check(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=Number.MAX_SAFE_INTEGER);return value;};
 const unique=(map,key)=>{const nodes=map.get(key);check(nodes?.length===1);return nodes[0];};
 const guarded=(key,work)=>{check(!active.has(key));active.add(key);try{return work();}finally{active.delete(key);}};
 const field=(object,key)=>{
  check(object?.type==='ObjectExpression'&&!['__proto__','prototype','constructor'].includes(key));
  const properties=object.properties.filter(p=>{check(p.type==='Property'&&!p.computed);return (p.key.name??p.key.value)===key;});
  check(properties.length===1);const p=properties[0];check(!p.method&&!p.shorthand);
  return guarded(p,()=>p.kind==='init'?read(p.value,object):p.kind==='get'?body(p.value,object):check(false));
 };
 const body=(fn,self)=>{check(!fn.async&&!fn.generator&&fn.params.length===0&&fn.body.body.length===1&&fn.body.body[0].type==='ReturnStatement');return read(fn.body.body[0].argument,self);};
 const read=(node,self)=>{
  check(--budget>0&&active.size<40&&node);
  if(node.type==='Literal')return typeof node.value==='boolean'?node.value:numeric(node.value);
  if(node.type==='ObjectExpression')return node;
  if(node.type==='ThisExpression'){check(self);return self;}
  if(node.type==='Identifier'){
   if(Object.hasOwn(bindings,node.name))return bindings[node.name];
   return guarded(node.name,()=>read(unique(declarations,node.name)));
  }
  if(node.type==='MemberExpression'){
   check(!node.computed&&node.property.type==='Identifier');const object=read(node.object,self),key=node.property.name;
   if(object?.type==='ObjectExpression')return field(object,key);
   check(object&&Object.hasOwn(object,key)&&!['__proto__','prototype','constructor'].includes(key));return object[key];
  }
  if(node.type==='BinaryExpression'){
   check(['+','*'].includes(node.operator));const a=numeric(read(node.left,self)),b=numeric(read(node.right,self));return numeric(node.operator==='+'?a+b:a*b);
  }
  if(node.type==='LogicalExpression'){
   check(node.operator==='||'&&node.right.type==='Literal'&&node.right.value===0);return numeric(read(node.left,self)) || 0;
  }
  if(node.type==='ConditionalExpression'){
   const test=read(node.test,self);check(typeof test==='boolean');return read(test?node.consequent:node.alternate,self);
  }
  if(node.type==='CallExpression'){
   if(node.callee.type==='MemberExpression'&&!node.callee.computed&&node.callee.object.name==='Math'&&node.callee.property.name==='round'){
    check(node.arguments.length===1);return Math.round(numeric(read(node.arguments[0],self)));
   }
   check(node.callee.type==='Identifier'&&node.arguments.length===0);
   return guarded(`function:${node.callee.name}`,()=>body(unique(functions,node.callee.name)));
  }
  check(false);
 };
 return node=>numeric(read(node));
}
