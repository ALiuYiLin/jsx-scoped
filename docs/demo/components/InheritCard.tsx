interface InheritCardProps {
  /** 父组件默认注入的 data-v-<父hash>；在父组件里写 <InheritCard /> 时由插件补上 */
  [key: `data-v-${string}`]: string | undefined
}

export default function InheritCard(scope: InheritCardProps) {
  // 需要被父 scoped 样式命中的每个标签都带上父级 data-v（逐层绑定原因见
  // 示例页 InheritCard 小节里的 ::: tip 警示）
  return (
    <div className="card" {...scope}>
      <p className="card__name" {...scope}>3. InheritCard 全元素展开父 data-v</p>
      <p className="card__desc" {...scope}>
        每个标签都带上父级 data-v，父的 .card__name / .card__desc 等内层规则也能命中。
      </p>
    </div>
  )
}
