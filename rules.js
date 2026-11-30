export function initial(){
  const p=Array(24).fill(0);
  for(const [i,n] of [[23,2],[12,5],[7,3],[5,5]]){p[i]=n;p[23-i]=-n}
  return {p,bar:[0,0],off:[0,0]};
}
export const side=t=>t===1?0:1;
export function moves(b,t,d){
  const idx=side(t), barred=b.bar[idx]>0;
  const froms=barred?[24]:Array.from({length:24},(_,i)=>i).filter(i=>b.p[i]*t>0);
  const distance=i=>t===1?i+1:24-i;
  const farthest=barred?25:Math.max(0,...froms.map(distance));
  const result=[];
  for(const from of froms){
    const dest=from===24?(t===1?24-d:d-1):from-t*d;
    if(dest>=0&&dest<24){
      if(b.p[dest]*t>=-1)result.push({from,to:dest,d});
    }else if(farthest<=6 && (distance(from)===d || distance(from)===farthest)){
      result.push({from,to:25,d});
    }
  }
  return result;
}
export function apply(b,t,m){
  const s={p:[...b.p],bar:[...b.bar],off:[...b.off]};
  if(m.from===24)s.bar[side(t)]--;else s.p[m.from]-=t;
  if(m.to===25)s.off[side(t)]++;
  else {
    if(s.p[m.to]===-t){s.bar[side(-t)]++;s.p[m.to]=0}
    s.p[m.to]+=t;
  }
  return s;
}
export function remaining(ds,d){const a=[...ds];a.splice(a.indexOf(d),1);return a}
export function legal(b,t,ds){
  const memo=new Map();
  function depth(pos,dice){
    if(!dice.length)return 0;
    const key=[pos.p.join(),pos.bar.join(),dice.join()].join('/');
    if(memo.has(key))return memo.get(key);
    let n=0;
    for(const d of new Set(dice)){
      for(const m of moves(pos,t,d)){
        n=Math.max(n,1+depth(apply(pos,t,m),remaining(dice,d)));
        if(n===dice.length)break;
      }
      if(n===dice.length)break;
    }
    memo.set(key,n);return n;
  }
  const count=depth(b,ds);
  const out=[];
  for(const d of new Set(ds))for(const m of moves(b,t,d)){
    if(1+depth(apply(b,t,m),remaining(ds,d))===count)out.push(m);
  }
  const high=Math.max(...out.map(m=>m.d));
  return count===1?out.filter(m=>m.d===high):out;
}
