import { createApp } from 'vue';
import 'katex/dist/katex.min.css';
import './styles/variables.scss';
import './styles/base.scss';
import './styles/layout.scss';
import './styles/markdown.scss';
import app from './app.vue';

/**
 * 创建并挂载 Markflow 桌面端 Vue 根应用实例
 */
const appInstance = createApp(app);

appInstance.mount('#app');
