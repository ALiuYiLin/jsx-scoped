import { defineComponent } from 'vue'

/**
 * Vue 专属：子组件零改造继承父级 scope。
 *
 * 父组件写 `<AutoScopedRoot />`，jsxScoped 默认注入 `data-v-<父hash>`；
 * 该属性不是本组件声明的 prop，于是被 Vue 当作普通 attrs 透传（fallthrough）
 * 自动落到「唯一根元素」上。
 *
 * 不需要任何 scoped 专用代码。注意：只在单根组件上生效（多根 / Fragment 根
 * 会触发 Vue 的 "could not be automatically inherited" 警告）。
 */
export default defineComponent({
  name: 'AutoScopedRoot',
  props: {
    label: { type: String, required: true },
  },
  setup(props) {
    return () => (
      <div class="auto-root">
        <span class="auto-root__label">{props.label}</span>
      </div>
    )
  },
})
