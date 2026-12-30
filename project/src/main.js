import {createApp, watch} from 'vue';
import {createPinia} from 'pinia';

import './index.scss';
import {applyThemeTokens} from './theme/tokens';
import App from './App.vue';
import {router} from './router';
import {store} from './store/store';
import {setBalanceSession} from './services/balanceSignals';
import {clearBudgets, invalidateBudgets} from './store/budgets';
import {configureApiSession, invalidateReads} from './services/httpClient';
import {setSocketSession} from './services/worldSocket';

import {IconManager} from './fontawesome.js'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
const _ = new IconManager()

applyThemeTokens();
const app = createApp(App);

configureApiSession(() => store.getters['auth/token'], () => {
  void store.dispatch('auth/clearData');
  const route = router.currentRoute.value;
  if (route.matched.some(record => record.meta.requiresAuth)) {
    void router.replace({path: '/users/login', query: {redirect: route.fullPath}});
  }
}, () => Number(store.state.auth.revision));

watch([() => store.getters['auth/token'], () => store.state.auth.revision, () => store.getters['auth/user']?.id],
  ([token, , user]) => {
    clearBudgets();
    setBalanceSession(user && token ? ({personal, objects}) => {
      invalidateReads();
      if (personal) void store.dispatch('auth/fetchData', {fresh: true}).catch(() => undefined);
      if (objects) invalidateBudgets();
    } : undefined);
    setSocketSession(user && token ? token : '');
  }, { immediate: true, flush: 'sync' });

app.component('font-awesome-icon', FontAwesomeIcon)

app
  .use(createPinia())
  .use(router)
  .use(store)

app.mount('#app');
