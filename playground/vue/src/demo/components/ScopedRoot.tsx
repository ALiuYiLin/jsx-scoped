import { defineComponent } from 'vue'

/**
 * Vue JSX 版 child-root 继承（与 React / Solid 示例同语义）：
 * 父组件（demo.tsx）默认在 <ScopedRoot> 上注入 data-v-<父hash>。
 * 本组件没有声明这个 attr，Vue 的 attrs 透传会自动把它落到唯一根元素上，
 * demo.scoped.scss 里的 .scoped-root 规则因此能命中它。
 */
export default defineComponent({
  name: 'ScopedRoot',
  props: {
    label: { type: String, required: true },
  },
  setup(props) {
    return () => (
      <div class="scoped-root">
        <span class="scoped-root__label">{props.label}</span>
      </div>
    )
  },
})
