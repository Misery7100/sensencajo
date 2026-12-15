window.__ModuleLoader__.load({
  id: 'sensencajo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    function Page() {
      return h('div', { style: { padding: 16, color: 'var(--dsw-alias-text-primary)' } }, 'sensencajo')
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'sensencajo' }, Page))
      },
    }
  },
})
