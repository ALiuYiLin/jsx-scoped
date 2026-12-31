import { splitProps } from 'solid-js'

interface DemoChildProps {
  label: string
  /** 父组件默认注入的 data-v-<parentHash> */
  [key: `data-v-${string}`]: string | undefined
}

/**
 * Solid 版 child-root 继承演示：
 * 父组件（demo.tsx）默认在 <DemoChild> 上注入 data-v-<父hash>；
 * 这里把 label 与 scope 属性拆开，再把 scope 属性展开到根元素。
 */
export default function DemoChild(props: DemoChildProps) {
  const [local, scope] = splitProps(props, ['label'])
  return (
    <div class="child-root-solid" {...scope}>
      <span>{local.label}</span>
    </div>
  )
}
