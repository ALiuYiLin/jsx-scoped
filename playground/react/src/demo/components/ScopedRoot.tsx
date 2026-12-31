interface ScopedRootProps {
  label: string
  /** 父组件默认注入的 data-v-<parentHash>（可继续透传到需要继承作用域的元素） */
  [key: `data-v-${string}`]: string | undefined
}

/**
 * 父组件（demo.tsx）会在 <ScopedRoot> 标签上默认注入 data-v-<父hash>，
 * 这里把接收到的 scope 属性继续展开到根元素；demo.scoped.scss 里的
 * .scoped-root 规则因此能命中本组件根元素。
 */
export default function ScopedRoot({ label, ...scope }: ScopedRootProps) {
  return (
    <div className="scoped-root" {...scope}>
      <span className="scoped-root__label">{label}</span>
    </div>
  )
}
