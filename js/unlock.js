// 機能の段階的な解放 (初心者が最初から大量の機能に混乱しないように)
// 条件はすべて「生涯の記録」で判定するため、どのリセットでも再び閉じることはない。

export const SYS = {
  gear:  { name: '装備', icon: 'weapon', cond: (m) => m.best >= 10, need: '最高深度10',
    intro: 'ボスや強敵が「装備」を落とすようになった。装備は帰還しても失われない。武器・王冠・指輪・護符・星遺物・動力核の6部位に装備して、核を強化しよう。' },
  forge: { name: '星工房', icon: 'hammer', cond: (m) => m.best >= 25, need: '最高深度25',
    intro: '星工房が開いた。いらない装備を分解して「星屑」に変え、装備の強化・進化・追加能力の再抽選・素材の合成ができる。強化に失敗はない。' },
  sats:  { name: '衛星', icon: 'sat', cond: (m) => m.best >= 40, need: '最高深度40',
    intro: '個性を持った衛星を編成できるようになった。編成した衛星は敵の周りを回り、種類ごとの攻撃を行う。衛星の強化(光子)や星紋との相乗効果もそのまま乗る。' },
  arts:  { name: '必殺技', icon: 'sparkle', cond: (m) => m.best >= 60, need: '最高深度60',
    intro: '必殺技を覚えた。戦闘画面のボタンで好きな時に発動でき、使うとクールタイムに入る。習得した技から選んで装備しよう。' },
  pact:  { name: '契約', icon: 'contract', cond: (m) => m.best >= 100, need: '最高深度100',
    intro: '禁忌の契約を結べるようになった。不利な条件を受け入れる代わりに、強力な力や報酬を得る。出撃前に選び、組み合わせるほど危険度と報酬が上がる。使わなくても進行には困らない。' },
  map:   { name: '宇宙探索', icon: 'map', cond: (m) => m.best >= 70, need: '最高深度70',
    intro: '星図の向こうに別の宇宙が見えた。宙域ごとに敵・ボス・特殊ルール・限定の星紋や装備が異なる。攻略深度に到達すると隣の宙域へ進める。' },
  lab:   { name: '研究所', icon: 'lab', cond: (m) => (m.life.pc[1] || 0) >= 1, need: '初めて転生する',
    intro: '星間研究所が稼働した。研究データを使って研究を始めると、時間経過(ゲームを閉じている間も一定時間まで)で完了し、新しい機能や遊び方が解放される。' },
  arena: { name: '特殊戦', icon: 'skull', cond: (m) => m.best >= 200 || (m.life.pc[1] || 0) >= 1, need: '最高深度200 または 転生',
    intro: '特殊戦に挑めるようになった。ボスだけが現れる「ボスラッシュ」、記録を競う「無限ボスラッシュ」、育成の成果を試す「レイド」がある。いつでも好きな時に挑戦できる。' },
  raid:  { name: 'レイド', icon: 'raid', cond: (m) => (m.life.pc[2] || 0) >= 1 || m.best >= 600, need: '覚醒する または 最高深度600',
    intro: '超高難度のレイドボスに挑めるようになった。時間内に与えたダメージで評価が決まり、レイド限定の素材と装備が手に入る。' },
};

export function sysOn(meta, id) {
  const s = SYS[id];
  return !!s && !!s.cond(meta);
}
/** 新しく解放された機能 (まだ紹介していないもの) */
export function newlyUnlocked(meta) {
  meta.seen ||= {};
  const out = [];
  for (const id in SYS) if (!meta.seen['sys_' + id] && sysOn(meta, id)) out.push(id);
  return out;
}
