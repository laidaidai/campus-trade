<template>
  <div
    class="messages-container"
    :class="{ 'is-mobile': isMobile, 'chat-open': isMobile && (currentConversation || isSystemMode) }"
  >
    <!-- 会话栏 -->
    <aside class="inbox" aria-label="会话列表">
      <header class="inbox-head">
        <h1>消息</h1>
        <router-link to="/feedback" class="inbox-feedback">反馈</router-link>
        <Transition name="badge-pop">
          <span v-if="unreadCount > 0" :key="unreadCount" class="inbox-badge">
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </span>
        </Transition>
      </header>

      <div class="inbox-list">
        <!-- 置顶：系统通知与平台公告 -->
        <button
          type="button"
          class="thread thread--system"
          :class="{ active: isSystemMode }"
          :aria-current="isSystemMode ? 'true' : undefined"
          @click="openSystemPanel"
        >
          <span class="thread-avatar thread-avatar--system" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
          </span>

          <span class="thread-body">
            <span class="thread-top">
              <b>系统通知与公告</b>
              <time v-if="latestSystemNotification">{{ formatTime(latestSystemNotification.created_at) }}</time>
            </span>
            <span class="thread-msg">
              {{ latestSystemNotification ? latestSystemNotification.title : '暂无通知' }}
            </span>
          </span>

          <span v-if="systemUnreadCount > 0" class="thread-unread">
            {{ systemUnreadCount > 99 ? '99+' : systemUnreadCount }}
          </span>
        </button>

        <button
          v-for="(conv, index) in conversations"
          :key="conv.id"
          type="button"
          class="thread"
          :class="{ active: !isSystemMode && currentConversation?.id === conv.id }"
          :aria-current="!isSystemMode && currentConversation?.id === conv.id ? 'true' : undefined"
          :style="{ '--i': Math.min(index, 7) }"
          v-reveal="{ variant: 'card', delay: Math.min(index, 5) * 45 }"
          @click="selectConversation(conv)"
        >
          <span class="thread-avatar">
            <img :src="getAvatarUrl(conv.other_user_avatar, conv.other_user_name)" alt="" />
            <span v-if="conv.product_image" class="thread-thumb">
              <img :src="getImageUrl(conv.product_image)" alt="" />
            </span>
          </span>

          <span class="thread-body">
            <span class="thread-top">
              <b>{{ conv.other_user_name }}</b>
              <time>{{ formatTime(conv.last_message_time) }}</time>
            </span>
            <span class="thread-msg">{{ formatLastMessage(conv) }}</span>
            <span class="thread-sub">
              <span class="thread-price">¥{{ formatPrice(conv.product_price) }}</span>
              <span class="thread-title">{{ conv.product_title }}</span>
            </span>
          </span>

          <span v-if="getUnreadCountForConv(conv) > 0" class="thread-unread">
            {{ getUnreadCountForConv(conv) > 99 ? '99+' : getUnreadCountForConv(conv) }}
          </span>
        </button>

        <div v-if="conversations.length === 0" class="inbox-empty">
          <div class="empty-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            </svg>
          </div>
          <p class="empty-title">还没有消息</p>
          <button type="button" class="btn btn-primary empty-action" @click="$router.push('/')">去逛逛</button>
        </div>
      </div>
    </aside>

    <!-- 聊天台 / 系统通知台 -->
    <section class="chat" aria-label="对话">
      <!-- 系统通知与平台公告详情台 -->
      <template v-if="isSystemMode">
        <header class="chat-head sys-head">
          <button v-if="isMobile" class="icon-btn" aria-label="返回会话列表" @click="backToList">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>

          <span class="thread-avatar thread-avatar--system sys-head-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
          </span>

          <div class="chat-who">
            <b>系统通知与平台公告</b>
          </div>

          <button
            v-if="systemUnreadCount > 0"
            type="button"
            class="sys-read-all-btn"
            @click="handleMarkAllSystemRead"
          >
            全部标为已读
          </button>
        </header>

        <div class="sys-filter-bar" role="tablist" aria-label="通知分类">
          <button
            v-for="tab in SYSTEM_CATEGORY_TABS"
            :key="tab.value"
            type="button"
            class="sys-filter-pill"
            :class="{ active: systemCategoryFilter === tab.value }"
            @click="changeSystemCategory(tab.value)"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="sys-stream">
          <div v-if="systemLoading" class="stream-loading">
            <span class="dot"></span><span class="dot"></span><span class="dot"></span>
          </div>

          <div v-else-if="systemNotifications.length === 0" class="sys-empty">
            <div class="blank-mark sys-empty-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
              </svg>
            </div>
            <p class="blank-title">暂无消息</p>
          </div>

          <article
            v-for="item in systemNotifications"
            :key="item.id"
            class="sys-card"
            :class="[
              `is-${item.severity || 'info'}`,
              { 'is-unread': !item.is_read, 'is-pinned': item.is_pinned }
            ]"
            @click="handleClickSystemItem(item)"
          >
            <header class="sys-card-head">
              <div class="sys-card-tags">
                <span v-if="item.is_pinned" class="sys-badge sys-badge--pin">置顶</span>
                <span v-if="item.scope === 'broadcast'" class="sys-badge sys-badge--broadcast">全站公告</span>
                <span
                  v-if="systemCategoryBadge(item)"
                  class="sys-badge"
                  :class="`sys-badge--${item.category || 'general'}`"
                >
                  {{ systemCategoryBadge(item) }}
                </span>
                <span v-if="!item.is_read" class="sys-unread-dot" aria-label="未读"></span>
              </div>
              <time class="sys-card-time">{{ formatFullTime(item.created_at) }}</time>
            </header>

            <h3 class="sys-card-title">{{ item.title }}</h3>
            <p class="sys-card-body">{{ item.content }}</p>

            <footer v-if="systemSenderName(item) || item.action_url || !item.is_read" class="sys-card-foot">
              <span v-if="systemSenderName(item)" class="sys-card-sender">{{ systemSenderName(item) }}</span>
              <div class="sys-card-actions">
                <button
                  v-if="!item.is_read"
                  type="button"
                  class="sys-link-btn"
                  @click.stop="handleMarkOneSystemRead(item)"
                >
                  标为已读
                </button>
                <button
                  v-if="item.action_url"
                  type="button"
                  class="sys-action-btn"
                  @click.stop="handleSystemAction(item)"
                >
                  {{ item.action_label || '前往处理' }} →
                </button>
              </div>
            </footer>
          </article>
        </div>
      </template>

      <div v-else-if="!currentConversation" class="chat-blank">
        <div class="blank-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5z"></path>
          </svg>
        </div>
        <p class="blank-title">{{ conversations.length ? '挑一个会话，接着聊' : '还没有会话' }}</p>
      </div>

      <template v-else>
        <!-- 头部：人 + 商品胶囊 + 更多；原来独占一行的商品条收进这里 -->
        <header class="chat-head">
          <button v-if="isMobile" class="icon-btn" aria-label="返回会话列表" @click="backToList">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>

          <img
            :src="getAvatarUrl(currentConversation.other_user_avatar, currentConversation.other_user_name)"
            alt=""
            class="chat-avatar"
          />

          <div class="chat-who">
            <b>{{ currentConversation.other_user_name }}</b>
          </div>

          <button class="product-pill" @click="viewProduct" :aria-label="`查看商品：${currentConversation.product_title}`">
            <img
              v-if="currentConversation.product_image"
              :src="getImageUrl(currentConversation.product_image)"
              alt=""
            />
            <span class="pill-price">¥{{ formatPrice(currentConversation.product_price) }}</span>
            <span class="pill-title">{{ currentConversation.product_title }}</span>
          </button>

          <div class="more-wrap" ref="moreWrapRef">
            <button
              class="icon-btn"
              :aria-expanded="showMoreMenu"
              aria-haspopup="menu"
              aria-label="更多操作"
              @click.stop="showMoreMenu = !showMoreMenu"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
              </svg>
            </button>
            <Transition name="menu-pop">
              <div v-if="showMoreMenu" class="more-menu" role="menu">
                <button class="more-menu-item" role="menuitem" @click="goSellerHome">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  卖家主页
                </button>
                <button class="more-menu-item is-danger" role="menuitem" @click="deleteFromMenu">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  删除会话
                </button>
              </div>
            </Transition>
          </div>
        </header>

        <!-- 消息流：日期分组、连续消息合并头像 -->
        <div ref="messagesContainer" class="stream" @scroll.passive="onStreamScroll">
          <div v-if="isLoadingMessages" class="stream-loading">
            <span class="dot"></span><span class="dot"></span><span class="dot"></span>
          </div>

          <template v-for="(message, index) in messages" :key="message.id">
            <div v-if="showDay(index)" class="day-chip">
              <span>{{ dayLabel(message.created_at) }}</span>
            </div>

            <div
              class="msg"
              :class="{
                mine: message.sender_id === currentUserId,
                'no-avatar': !showAvatar(index),
                'is-order': message.type === 'order'
              }"
              :style="{ '--m-i': Math.min(index, 8) }"
            >
              <div class="msg-avatar">
                <img
                  v-if="showAvatar(index)"
                  :src="getAvatarUrl(message.sender_avatar, message.sender_name)"
                  alt=""
                />
              </div>

              <div class="msg-main">
                <div v-if="message.type === 'text'" class="bubble">{{ message.content }}</div>
                <button
                  v-else-if="message.type === 'image' && messageImage(message)"
                  type="button"
                  class="bubble bubble-image"
                  aria-label="查看聊天图片"
                  @click="previewUrl = messageImage(message)"
                >
                  <img :src="messageImage(message)" alt="聊天图片" loading="lazy" />
                </button>
                <OrderMessage
                  v-else-if="message.type === 'order'"
                  :order-data="JSON.parse(message.content)"
                  :is-mine="message.sender_id === currentUserId"
                  :is-seller="isSeller"
                  :is-latest-order="isLatestOrder(message, index)"
                  @modify-price="handleModifyPrice"
                  @confirm="handleSellerConfirm"
                  @cancel="handleCancelOrder"
                  @view-order="handleViewOrder"
                />

                <div v-if="isLastOfGroup(index)" class="msg-meta">
                  <time>{{ formatMessageTime(message.created_at) }}</time>
                  <span
                    v-if="message.sender_id === currentUserId && isLastOwn(index)"
                    class="read"
                    :class="{ done: message.is_read }"
                  >{{ message.is_read ? '已读' : '送达' }}</span>
                </div>
              </div>
            </div>
          </template>

          <div v-if="isTyping" class="typing" aria-live="polite">
            <span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            {{ currentConversation.other_user_name }} 正在输入
          </div>
        </div>

        <!-- 往上翻时给一个回到底部的入口 -->
        <Transition name="latest-pop">
          <button v-if="!isNearBottom" class="to-latest" @click="backToLatest">
            最新
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14M19 12l-7 7-7-7"/>
            </svg>
          </button>
        </Transition>

        <!-- 输入坞：交易入口并到这一行，省掉原来的一条横条 -->
        <div class="composer">
          <button
            v-if="!isSeller"
            class="order-entry"
            :class="{ 'is-off': currentConversation.product_status !== 'available' || !tradeEnabled }"
            :disabled="currentConversation.product_status !== 'available' || !tradeEnabled"
            :aria-label="orderEntryText"
            @click="handleCreateOrderClick"
          >
            <span class="yen" aria-hidden="true">¥</span>
            <span class="order-entry-text">{{ orderEntryText }}</span>
          </button>

          <div class="composer-box">
            <button
              type="button"
              class="pick-image"
              :disabled="!chatEnabled || uploadingImage"
              :aria-label="uploadingImage ? '图片上传中' : '发送图片'"
              :title="uploadingImage ? '图片上传中' : '发送图片'"
              @click="imageInput?.click()"
            >
              <svg v-if="!uploadingImage" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="3"></rect>
                <circle cx="8.5" cy="9.5" r="1.6"></circle>
                <path d="M20 16l-4.2-4.2a1.6 1.6 0 0 0-2.3 0L6 19"></path>
              </svg>
              <span v-else class="pick-spinner" aria-hidden="true"></span>
            </button>
            <input
              ref="imageInput"
              class="pick-image-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              @change="handleImagePicked"
            />
            <textarea
              ref="inputEl"
              v-model="messageInput"
              :placeholder="chatEnabled ? '说点什么…' : '平台暂时关闭了站内私信'"
              aria-label="消息内容"
              :disabled="!chatEnabled"
              @keydown.enter.exact="handleEnterKey"
              @input="handleTyping"
              rows="1"
            ></textarea>
            <button
              class="send"
              :disabled="!messageInput.trim() || !chatEnabled"
              aria-label="发送消息"
              @click="handleSendMessage"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/>
              </svg>
              <span>发送</span>
            </button>
          </div>
        </div>
      </template>
    </section>

    <!-- 聊天图片大图预览 -->
    <Transition name="preview-fade">
      <div
        v-if="previewUrl"
        class="chat-preview"
        role="dialog"
        aria-label="图片预览"
        @click.self="previewUrl = ''"
      >
        <img :src="previewUrl" alt="聊天图片预览" />
        <button type="button" class="chat-preview-close" aria-label="关闭预览" @click="previewUrl = ''">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    </Transition>

    <!-- 撤回提示 -->
    <UndoToast
      ref="undoToastRef"
      :message="undoMessage"
      @undo="handleUndoDelete"
    />

    <!-- 交易 / 改价 / 订单详情弹层 -->
    <CreateOrderDialog
      :visible="showCreateOrderDialog"
      :product="{
        title: currentConversation?.product_title,
        price: currentConversation?.product_price,
        image: currentConversation?.product_image ? getImageUrl(currentConversation.product_image) : ''
      }"
      @close="showCreateOrderDialog = false"
      @submit="handleCreateOrder"
    />

    <ModifyPriceDialog
      :visible="showModifyPriceDialog"
      :order-data="currentOrderData"
      @close="showModifyPriceDialog = false"
      @submit="handlePriceModified"
    />

    <OrderDetailDialog
      v-if="selectedOrderDetail"
      :visible="showOrderDetailDialog"
      :order="selectedOrderDetail"
      @close="showOrderDetailDialog = false"
      @updated="handleOrderDetailUpdated"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useUserStore } from '../stores/user';
import socketService from '../utils/socket';
import * as messageApi from '../api/message';
import { uploadSingleImage } from '../api/upload';
import UndoToast from '../components/UndoToast.vue';
import toast from '../utils/toast';
import OrderMessage from '../components/OrderMessage.vue';
import CreateOrderDialog from '../components/CreateOrderDialog.vue';
import ModifyPriceDialog from '../components/ModifyPriceDialog.vue';
import OrderDetailDialog from '../components/OrderDetailDialog.vue';
import { createOrder, getOrderById, getMyOrders, cancelOrder, ackOrderRisk } from '../api/order';
import { getImageUrl } from '../config';
import { resolveAvatar } from '../utils/avatar';
import { formatPrice } from '../utils/price';
import { useFeatureStore } from '../stores/feature';

const router = useRouter();
const userStore = useUserStore();

// 获取头像URL，带智能回退
const getAvatarUrl = (avatar, username) => resolveAvatar(avatar, username);

// 数据
const conversations = ref([]);
const currentConversation = ref(null);
const messages = ref([]);

// 聊天图片：预览层、文件选择框、上传中
const previewUrl = ref('');
const imageInput = ref(null);
const uploadingImage = ref(false);
const CHAT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// 图片消息的 content 存的是站内相对路径（/uploads/...），兼容历史 JSON 形态
const messageImage = (message) => {
  const raw = String(message?.content || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') || /^https?:\/\//.test(raw)) return getImageUrl(raw);
  try {
    const data = JSON.parse(raw);
    if (data?.url || data?.image) return getImageUrl(data.url || data.image);
  } catch (e) {
    // 非 JSON 内容按普通图片地址处理
  }
  return '';
};

// 系统通知与平台公告
const isSystemMode = ref(false);
const systemNotifications = ref([]);
const systemUnreadCount = ref(0);
const systemLoading = ref(false);
const systemCategoryFilter = ref('all');

const SYSTEM_CATEGORY_TABS = [
  { value: 'all', label: '全部' },
  { value: 'announcement', label: '平台公告' },
  { value: 'phone_reminder', label: '手机号绑定' },
  { value: 'account_security', label: '账号安全' },
  { value: 'profile_issue', label: '资料整改' },
  { value: 'review_issue', label: '评价问题' },
  { value: 'product_issue', label: '商品问题' },
  { value: 'order_dispute', label: '订单纠纷' }
];

const SYSTEM_CATEGORY_LABELS = {
  announcement: '平台公告',
  phone_reminder: '手机号绑定',
  account_security: '账号安全',
  profile_issue: '资料整改',
  review_issue: '评价问题',
  product_issue: '商品问题',
  order_dispute: '订单纠纷',
  general: '系统通知'
};

const latestSystemNotification = computed(() => systemNotifications.value[0] || null);

const systemCategoryBadge = (item) => {
  const label = SYSTEM_CATEGORY_LABELS[item.category] || '系统通知';
  if (item.scope === 'broadcast' && ['announcement', 'general'].includes(item.category || 'general')) return '';
  return label;
};

const systemSenderName = (item) => {
  const name = item.sender_name || '';
  return name && !['校园交易系统', '校园易物系统'].includes(name) ? name : '';
};

// 用户验证状态
const isUserValid = ref(false);
const messageInput = ref('');
const featureStore = useFeatureStore();
const chatEnabled = computed(() => featureStore.isEnabled('chat'));
const tradeEnabled = computed(() => featureStore.isEnabled('trade'));
const isLoadingMessages = ref(false);
const isTyping = ref(false);
const unreadCount = ref(0);
const messagesContainer = ref(null);
const inputEl = ref(null);
const isMobile = ref(false);
const undoToastRef = ref(null);
const undoMessage = ref('');
const deletedConversation = ref(null);
let deleteTimer = null;

// 订单相关状态
const showCreateOrderDialog = ref(false);
const showModifyPriceDialog = ref(false);
const currentOrderData = ref(null);
const showOrderDetailDialog = ref(false);
const selectedOrderDetail = ref(null);

let typingTimeout = null;

// 检测是否为手机布局
const checkMobile = () => {
  // 手机边界：小于 768px；平板保留双栏
  isMobile.value = window.innerWidth < 768;
};

// 移动端返回到会话列表
const backToList = () => {
  currentConversation.value = null;
  isSystemMode.value = false;
};

const currentUserId = computed(() => {
  const userId = userStore.userInfo?.id;
  return userId;
});

// 判断当前用户是否是卖家
const isSeller = computed(() => {
  return currentConversation.value?.seller_id === currentUserId.value;
});

// ---------- 消息分组：日期 / 连发 / 已读 ----------
const BURST_GAP = 5 * 60 * 1000

const dayKey = (raw) => {
  const d = new Date(raw)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

const dayLabel = (raw) => {
  const d = new Date(raw)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const t = d.getTime()
  if (t >= startOfToday) return '今天'
  if (t >= startOfToday - 86400000) return '昨天'
  const sameYear = d.getFullYear() === now.getFullYear()
  return sameYear
    ? `${d.getMonth() + 1} 月 ${d.getDate()} 日`
    : `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

const showDay = (index) => {
  if (index === 0) return true
  return dayKey(messages.value[index].created_at) !== dayKey(messages.value[index - 1].created_at)
}

// 同一人、5 分钟内连续发的消息算一段，只留一次头像和一次时间
const sameBurst = (a, b) => {
  if (!a || !b || a.sender_id !== b.sender_id) return false
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime() < BURST_GAP
}

const showAvatar = (index) => {
  const message = messages.value[index]
  if (!message || message.sender_id === currentUserId.value) return false
  if (index === 0) return true
  return !sameBurst(messages.value[index - 1], message) || showDay(index)
}

const isLastOfGroup = (index) => {
  const message = messages.value[index]
  const next = messages.value[index + 1]
  if (!next) return true
  return !sameBurst(message, next) || showDay(index + 1)
}

// 已读只标在「我发出的最后一条」上，不再每行重复
const isLastOwn = (index) => {
  for (let i = index + 1; i < messages.value.length; i++) {
    if (messages.value[i].sender_id === currentUserId.value) return false
  }
  return true
}

// 交易入口在输入坞里，文案随商品状态收回
const orderEntryText = computed(() => {
  const status = currentConversation.value?.product_status
  if (status === 'reserved') return '已被预订'
  if (status === 'sold') return '已售出'
  return '发起交易'
})

// 判断是否是最新的订单消息
const isLatestOrder = (message, currentIndex) => {
  if (message.type !== 'order') return true;
  
  try {
    const currentOrderData = JSON.parse(message.content);
    const productId = currentOrderData.product_id;
    
    // 检查后面是否还有相同商品的订单消息
    for (let i = currentIndex + 1; i < messages.value.length; i++) {
      const laterMessage = messages.value[i];
      if (laterMessage.type === 'order') {
        try {
          const laterOrderData = JSON.parse(laterMessage.content);
          if (laterOrderData.product_id === productId) {
            // 有更新的订单消息
            return false;
          }
        } catch (e) {
          // 解析失败，忽略
        }
      }
    }
    
    return true;
  } catch (e) {
    return true;
  }
};

// 加载系统消息与平台公告
const loadSystemNotifications = async () => {
  systemLoading.value = true;
  try {
    const res = await messageApi.getSystemNotifications({
      category: systemCategoryFilter.value,
      limit: 60
    });
    systemNotifications.value = res.items || [];
    if (typeof res.unreadCount === 'number') {
      systemUnreadCount.value = res.unreadCount;
    }
  } catch (error) {
    console.error('Failed to load system notifications:', error);
  } finally {
    systemLoading.value = false;
  }
};

const openSystemPanel = async () => {
  isSystemMode.value = true;
  currentConversation.value = null;
  await loadSystemNotifications();
};

const changeSystemCategory = async (cat) => {
  if (systemCategoryFilter.value === cat) return;
  systemCategoryFilter.value = cat;
  await loadSystemNotifications();
};

const handleMarkOneSystemRead = async (item) => {
  if (!item || item.is_read) return;
  try {
    const res = await messageApi.markSystemNotificationRead(item.id);
    item.is_read = 1;
    if (typeof res.systemUnread === 'number') systemUnreadCount.value = res.systemUnread;
    else systemUnreadCount.value = Math.max(0, systemUnreadCount.value - 1);
    if (typeof res.count === 'number') unreadCount.value = res.count;
  } catch (error) {
    console.error('标记系统消息已读失败:', error);
  }
};

const handleClickSystemItem = (item) => {
  if (!item.is_read) handleMarkOneSystemRead(item);
};

const handleSystemAction = async (item) => {
  if (!item.is_read) await handleMarkOneSystemRead(item);
  if (item.action_url) {
    router.push(item.action_url);
  }
};

const handleMarkAllSystemRead = async () => {
  try {
    const res = await messageApi.markAllSystemNotificationsRead();
    systemNotifications.value.forEach((n) => { n.is_read = 1; });
    systemUnreadCount.value = 0;
    if (typeof res.count === 'number') unreadCount.value = res.count;
    toast.success('已全部标为已读');
  } catch (error) {
    toast.error('操作失败，请重试');
  }
};

const formatFullTime = (raw) => {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 加载会话列表
const loadConversations = async () => {
  try {
    const res = await messageApi.getUserConversations();
    conversations.value = res.conversations || [];
  } catch (error) {
    console.error('Failed to load conversations:', error);
  }
};

// 选择会话
const selectConversation = async (conv) => {
  isSystemMode.value = false;
  // 防止重复点击
  if (currentConversation.value?.id === conv.id) {
    return;
  }
  
  try {
    currentConversation.value = conv;
    isNearBottom.value = true;
    await loadMessages(conv.id);
    
    // 标记为已读
    await messageApi.markMessagesAsRead(conv.id);
    if (socketService.isConnected) {
      socketService.markAsRead(conv.id);
    }
    
    // 更新会话列表中的未读数
    const index = conversations.value.findIndex(c => c.id === conv.id);
    if (index > -1) {
      const isBuyer = conversations.value[index].buyer_id === currentUserId.value;
      if (isBuyer) {
        conversations.value[index].buyer_unread_count = 0;
      } else {
        conversations.value[index].seller_unread_count = 0;
      }
    }
  } catch (error) {
    console.error('选择会话失败:', error);
    toast.error('加载会话失败，请重试');
  }
};

// 加载消息历史
const loadMessages = async (conversationId) => {
  isLoadingMessages.value = true;
  try {
    const res = await messageApi.getConversationMessages(conversationId);
    messages.value = res.messages || [];
    await nextTick();
    scrollToBottom();
  } catch (error) {
    console.error('Failed to load messages:', error);
  } finally {
    isLoadingMessages.value = false;
  }
};

// 发送消息
// 中文输入法回车选词不发送（composition 守卫），Shift+Enter 也不触发
const handleEnterKey = (e) => {
  if (e.isComposing || e.keyCode === 229 || e.shiftKey) return;
  handleSendMessage();
};

const handleSendMessage = async () => {
  if (!chatEnabled.value) {
    toast.warning('平台暂时关闭了站内私信');
    return;
  }
  if (!messageInput.value.trim() || !currentConversation.value) {
    return;
  }

  const content = messageInput.value.trim();
  messageInput.value = '';
  // 重置自动增高的输入框
  nextTick(() => {
    const el = inputEl.value;
    if (el) el.style.height = 'auto';
  });

  try {
    await dispatchMessage(content, 'text');
  } catch (error) {
    console.error('发送消息失败:', error);
    toast.error('发送消息失败');
    // 恢复输入内容
    messageInput.value = content;
  }
};

// 文本与图片共用同一条发送链路：优先 WebSocket，未连上时退回 HTTP
const dispatchMessage = async (content, type) => {
  if (!currentConversation.value) return;

  if (socketService.isConnected) {
    socketService.sendMessage({
      conversationId: currentConversation.value.id,
      receiverId: currentConversation.value.other_user_id,
      content,
      type
    });
    socketService.stopTyping(
      currentConversation.value.id,
      currentConversation.value.other_user_id
    );
    return;
  }

  const response = await messageApi.sendMessage({
    conversation_id: currentConversation.value.id,
    receiver_id: currentConversation.value.other_user_id,
    content,
    type
  });
  if (response.message) {
    messages.value.push(response.message);
    nextTick(() => scrollToBottom());
  }
  loadConversations();
};

// 选图后先上传，拿到站内地址再作为图片消息发出
const handleImagePicked = async (event) => {
  const input = event.target;
  const file = input.files?.[0];
  input.value = '';
  if (!file || uploadingImage.value) return;

  if (!chatEnabled.value) {
    toast.warning('平台暂时关闭了站内私信');
    return;
  }
  if (!currentConversation.value) return;
  if (!CHAT_IMAGE_TYPES.includes(file.type)) {
    toast.warning('只支持 JPG / PNG / WebP / GIF 图片');
    return;
  }
  if (file.size > CHAT_IMAGE_MAX_BYTES) {
    toast.warning('图片不能超过 10MB');
    return;
  }

  uploadingImage.value = true;
  try {
    // 聊天图片与商品图共用上传目录，后台文件管理按是否被引用决定可否删除
    const res = await uploadSingleImage(file, 'products');
    const url = res?.data?.url;
    if (!url) throw new Error('上传未返回图片地址');
    await dispatchMessage(url, 'image');
    nextTick(() => scrollToBottom());
  } catch (error) {
    console.error('发送图片失败:', error);
    toast.error(error?.response?.data?.message || '图片发送失败，请重试');
  } finally {
    uploadingImage.value = false;
  }
};

// 处理正在输入
const handleTyping = () => {
  // 输入框自动增高（闲鱼式单行起、多行撑开）
  nextTick(() => {
    const el = inputEl.value;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 132) + 'px';
  });

  if (!currentConversation.value) return;

  socketService.typing(
    currentConversation.value.id,
    currentConversation.value.other_user_id
  );

  // 3秒后自动停止输入状态
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    socketService.stopTyping(
      currentConversation.value.id,
      currentConversation.value.other_user_id
    );
  }, 3000);
};

// 查看商品
const viewProduct = () => {
  if (currentConversation.value?.product_id) {
    router.push(`/product/${currentConversation.value.product_id}`);
  }
};

// 头部三点菜单：访问卖家主页
const showMoreMenu = ref(false);
const moreWrapRef = ref(null);

const goSellerHome = () => {
  showMoreMenu.value = false;
  const sellerId = currentConversation.value?.seller_id;
  if (sellerId) {
    router.push(`/user/${sellerId}`);
  }
};

const handleGlobalClickForMenu = (e) => {
  if (showMoreMenu.value && moreWrapRef.value && !moreWrapRef.value.contains(e.target)) {
    showMoreMenu.value = false;
  }
};

const handleKeydownForMenu = (e) => {
  if (e.key === 'Escape') {
    showMoreMenu.value = false;
  }
};

// 处理发起交易按钮点击
const handleCreateOrderClick = () => {
  if (!tradeEnabled.value) {
    toast.warning('平台暂时关闭了交易，请稍后再试');
    return;
  }
  if (currentConversation.value?.product_status === 'available') {
    showCreateOrderDialog.value = true;
  }
};

// 滚动到底部
const scrollToBottom = () => {
  if (messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
    isNearBottom.value = true;
  }
};

// 用户往上翻时露出「最新」入口
const isNearBottom = ref(true);
const onStreamScroll = () => {
  const el = messagesContainer.value;
  if (!el) return;
  isNearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
};

const backToLatest = () => {
  const el = messagesContainer.value;
  if (!el) return;
  el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  isNearBottom.value = true;
};

// 更多菜单里的删除：先收菜单，再走原有的撤回逻辑
const deleteFromMenu = () => {
  showMoreMenu.value = false;
  if (currentConversation.value) handleDeleteConversation(currentConversation.value);
};

// 获取会话未读数
const getUnreadCountForConv = (conv) => {
  const isBuyer = conv.buyer_id === currentUserId.value;
  return isBuyer ? conv.buyer_unread_count : conv.seller_unread_count;
};

// 格式化时间
const formatTime = (time) => {
  if (!time) return '';
  const date = new Date(time);
  const now = new Date();
  const diff = now - date;
  
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
};

// 格式化最后一条消息显示
const formatLastMessage = (conv) => {
  if (!conv.last_message) return '暂无消息';

  // 图片消息存的是站内相对路径，列表里给个可读占位而不是裸露的文件名
  if (/^\/uploads\/[^\s]+\.(jpe?g|png|gif|webp)$/i.test(conv.last_message.trim())) {
    return '[图片]';
  }

  // 尝试解析JSON（订单消息）
  try {
    const orderData = JSON.parse(conv.last_message);
    if (orderData.product_id && orderData.status) {
      // 这是订单消息
      const statusMap = {
        'pending': '您有一个待确认的订单',
        'modified': '订单价格已修改',
        'confirmed': '订单已确认',
        'rejected': '订单已取消'
      };
      return statusMap[orderData.status] || '订单消息';
    }
  } catch (e) {
    // 不是JSON，正常文本消息
  }
  
  return conv.last_message;
};

const formatMessageTime = (time) => {
  const date = new Date(time);
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
};

// 加载未读数
const loadUnreadCount = async () => {
  try {
    const res = await messageApi.getUnreadCount();
    unreadCount.value = res.count || 0;
  } catch (error) {
    console.error('Failed to load unread count:', error);
  }
};

// 删除会话
const handleDeleteConversation = async (conv) => {
  try {
    // 先从UI移除，提供撤回入口
    deletedConversation.value = { ...conv };
    conversations.value = conversations.value.filter(c => c.id !== conv.id);

    if (currentConversation.value?.id === conv.id) {
      currentConversation.value = null;
      messages.value = [];
    }

    // 显示撤回提示（明确后果：逾期后聊天记录删除）
    undoMessage.value = `已删除与 ${conv.other_user_name} 的会话，4 秒内可撤回，逾期聊天记录将删除`;
    undoToastRef.value?.show();

    // 清理已有计时器
    if (deleteTimer) {
      clearTimeout(deleteTimer);
      deleteTimer = null;
    }

    // 延迟真正删除（4秒可撤回）
    deleteTimer = setTimeout(async () => {
      try {
        if (deletedConversation.value && deletedConversation.value.id === conv.id) {
          await messageApi.deleteConversation(conv.id);
          deletedConversation.value = null;
          await loadUnreadCount();
        }
      } catch (err) {
        console.error('延迟删除会话失败:', err);
      } finally {
        deleteTimer = null;
      }
    }, 4000);
  } catch (error) {
    console.error('删除会话失败:', error);
    toast.error('删除会话失败');
  }
};

// 撤回删除会话
const handleUndoDelete = () => {
  if (!deletedConversation.value) return;

  try {
    // 取消定时删除
    if (deleteTimer) {
      clearTimeout(deleteTimer);
      deleteTimer = null;
    }

    // 恢复到列表
    conversations.value.push(deletedConversation.value);
    conversations.value.sort((a, b) => 
      new Date(b.last_message_time || 0) - new Date(a.last_message_time || 0)
    );

    deletedConversation.value = null;
    toast.success('已撤回删除');
  } catch (error) {
    console.error('撤回失败:', error);
    deletedConversation.value = null;
    toast.error('撤回失败');
  }
};

// Socket 事件处理
const handleNewMessage = (data) => {
  const { conversationId, message } = data;
  
  
  
  // 如果是当前会话的消息
  if (currentConversation.value?.id === conversationId) {
    // 检查是否已经存在（避免重复）
    const exists = messages.value.some(m => 
      m.id === message.id || 
      (m.content === message.content && m.created_at === message.created_at)
    );
    
    if (!exists) {
      messages.value.push(message);
      nextTick(() => scrollToBottom());
    }
    
    // 如果是对方发来的消息，自动标记为已读
    if (message.sender_id !== currentUserId.value) {
      messageApi.markMessagesAsRead(conversationId);
      socketService.markAsRead(conversationId);
    }
  } else if (message.sender_id !== currentUserId.value) {
    // 只有对方发来的消息才更新会话列表（避免重复更新）
    loadConversations();
  }
  
  // 更新未读数（只有对方发来的消息才更新）
  if (message.sender_id !== currentUserId.value) {
    loadUnreadCount();
  }
};

const handleMessageSent = (data) => {
  const { conversationId, message } = data;
  
  
  
  // 添加到当前会话的消息列表
  if (currentConversation.value?.id === conversationId) {
    messages.value.push(message);
    nextTick(() => scrollToBottom());
  }
  
  // 更新会话列表
  loadConversations();
};

const handleUnreadCountUpdated = (data) => {
  if (typeof data?.count === 'number') unreadCount.value = data.count;
  if (typeof data?.systemUnread === 'number') systemUnreadCount.value = data.systemUnread;
};

const handleSystemNotificationPush = (data) => {
  const notif = data?.notification;
  if (!notif) return;
  if (systemCategoryFilter.value === 'all' || systemCategoryFilter.value === notif.category) {
    const exists = systemNotifications.value.some((n) => n.id === notif.id);
    if (!exists) {
      systemNotifications.value.unshift({ ...notif, is_read: 0 });
    }
  }
  systemUnreadCount.value += 1;
  toast.info(`新系统通知：${notif.title}`);
};

const handleUserTyping = (data) => {
  if (currentConversation.value?.id === data.conversationId) {
    isTyping.value = true;
  }
};

const handleUserStopTyping = (data) => {
  if (currentConversation.value?.id === data.conversationId) {
    isTyping.value = false;
  }
};

const handleMessagesRead = (data) => {
  const { conversationId } = data;
  
  
  
  // 如果是当前会话,更新消息的已读状态
  if (currentConversation.value?.id === conversationId) {
    messages.value.forEach(msg => {
      if (msg.sender_id === currentUserId.value) {
        msg.is_read = true;
      }
    });
  }
  
  // 重新加载会话列表以更新未读数（实时刷新）
  loadConversations();
};

// 生命周期
onMounted(async () => {
  // 验证用户状态
  const validation = await userStore.validateUser();
  if (!validation.success) {
    userStore.logout();
    router.push('/');
    return;
  }
  
  isUserValid.value = true;
  
  // 检测移动端
  checkMobile();
  window.addEventListener('resize', checkMobile);

  // 三点菜单：点击外部 / ESC 关闭
  document.addEventListener('click', handleGlobalClickForMenu);
  document.addEventListener('keydown', handleKeydownForMenu);
  
  // 连接 WebSocket
  const token = localStorage.getItem('token');
  if (token) {
    socketService.connect(token);
  }

  
  // 注册事件监听
  socketService.on('new_message', handleNewMessage);
  socketService.on('message_sent', handleMessageSent);
  socketService.on('unread_count_updated', handleUnreadCountUpdated);
  socketService.on('user_typing', handleUserTyping);
  socketService.on('user_stop_typing', handleUserStopTyping);
  socketService.on('messages_read', handleMessagesRead);
  socketService.on('system_notification', handleSystemNotificationPush);

  // 加载数据
  await Promise.all([loadConversations(), loadSystemNotifications(), loadUnreadCount()]);
  
  // 如果有路由参数,直接打开对应会话或系统通知
  const conversationId = router.currentRoute.value.query.conversationId;
  const tab = router.currentRoute.value.query.tab;
  if (tab === 'system') {
    isSystemMode.value = true;
  } else if (conversationId) {
    const conv = conversations.value.find(c => c.id === parseInt(conversationId));
    if (conv) {
      await selectConversation(conv);
      const wantBuy = router.currentRoute.value.query.buy === '1';
      if (wantBuy && conv.buyer_id === currentUserId.value && conv.product_status === 'available') {
        showCreateOrderDialog.value = true;
        // 下单意图只消费一次，关掉弹窗后刷新/返回不再自动弹出
        router.replace({ name: 'Messages', query: { conversationId: String(conv.id) } });
      }
    }
  } else if (!isMobile.value && (systemUnreadCount.value > 0 || (conversations.value.length === 0 && systemNotifications.value.length > 0))) {
    isSystemMode.value = true;
  }
});

// 订单相关功能
// 发起交易
const handleCreateOrder = async (orderInfo) => {
  try {
    // 二次校验：商品必须在售
    if (currentConversation.value?.product_status !== 'available') {
      toast.error(
        currentConversation.value?.product_status === 'reserved'
          ? '该商品已被预订，无法发起交易'
          : currentConversation.value?.product_status === 'frozen'
            ? '该商品存在处理中的交易纠纷，已暂停交易'
            : '该商品已售出，无法发起交易'
      );
      return;
    }

    const orderData = {
      product_id: currentConversation.value.product_id,
      product_title: currentConversation.value.product_title,
      product_image: currentConversation.value.product_image,
      original_price: currentConversation.value.product_price,
      final_price: currentConversation.value.product_price,
      delivery_mode: orderInfo.delivery_mode,
      meetup_place: orderInfo.meetup_place,
      meetup_time: orderInfo.meetup_time,
      address_id: orderInfo.address_id,
      address_detail: orderInfo.address_detail,
      status: 'pending',
      remark: orderInfo.remark
    };

    // 先落一条待确认订单，买家在「我的订单」能看到并取消；卖家确认时才占货
    const requestResponse = await createOrder({
      product_id: orderData.product_id,
      conversation_id: currentConversation.value.id,
      price: orderData.final_price,
      delivery_mode: orderData.delivery_mode,
      meetup_place: orderData.meetup_place,
      meetup_time: orderData.meetup_time,
      address_id: orderData.address_id,
      remark: orderData.remark,
      as_request: true
    });
    if (requestResponse.success === false) {
      throw new Error(requestResponse.message || '发起交易失败');
    }
    const requestOrder = requestResponse.data || {};
    orderData.order_id = requestOrder.order_id;
    orderData.final_price = Number(requestOrder.price ?? orderData.final_price);
    orderData.status = 'pending';

    // 发起交易弹窗中已勾选风险告知，落库确认时间（失败不阻断，完成交易时会再次要求确认）
    if (requestOrder.order_id) {
      ackOrderRisk(requestOrder.order_id).catch(() => {});
    }

    const response = await messageApi.sendMessage({
      conversation_id: currentConversation.value.id,
      receiver_id: currentConversation.value.seller_id,
      content: JSON.stringify(orderData),
      type: 'order'
    });

    showCreateOrderDialog.value = false;
    toast.success('交易请求已发送');
    
    // 立即更新当前会话的最后一条消息
    const convIndex = conversations.value.findIndex(c => c.id === currentConversation.value.id);
    if (convIndex !== -1) {
      conversations.value[convIndex].last_message = JSON.stringify(orderData);
      conversations.value[convIndex].last_message_time = new Date().toISOString();
      
      // 将这个会话移到列表顶部
      const conv = conversations.value.splice(convIndex, 1)[0];
      conversations.value.unshift(conv);
    }
    
    // 如果有返回的消息，添加到消息列表
    if (response.message) {
      messages.value.push(response.message);
      nextTick(() => scrollToBottom());
    }
  } catch (error) {
    console.error('发送订单失败:', error);
    toast.error('发送交易请求失败');
    showCreateOrderDialog.value = false;
  }
};

// 修改价格
const handleModifyPrice = (orderData) => {
  currentOrderData.value = orderData;
  showModifyPriceDialog.value = true;
};

// 提交修改后的价格
const handlePriceModified = async (data) => {
  try {
    const newOrderData = {
      ...currentOrderData.value,
      final_price: data.new_price,
      status: 'modified'
    };

    const response = await messageApi.sendMessage({
      conversation_id: currentConversation.value.id,
      receiver_id: currentConversation.value.buyer_id,
      content: JSON.stringify(newOrderData),
      type: 'order'
    });

    showModifyPriceDialog.value = false;
    toast.success('价格已修改');
    
    // 立即更新当前会话的最后一条消息
    const convIndex = conversations.value.findIndex(c => c.id === currentConversation.value.id);
    if (convIndex !== -1) {
      conversations.value[convIndex].last_message = JSON.stringify(newOrderData);
      conversations.value[convIndex].last_message_time = new Date().toISOString();
      
      // 将这个会话移到列表顶部
      const conv = conversations.value.splice(convIndex, 1)[0];
      conversations.value.unshift(conv);
    }
    
    // 如果有返回的消息，添加到消息列表
    if (response.message) {
      messages.value.push(response.message);
      nextTick(() => scrollToBottom());
    }
  } catch (error) {
    console.error('修改价格失败:', error);
    toast.error('修改价格失败');
  }
};

// 卖家确认交易：创建正式订单并进入待面交/待发货
const handleSellerConfirm = async (orderData) => {
  try {
    const response = await createOrder({
      product_id: orderData.product_id,
      seller_id: currentConversation.value.seller_id,
      order_id: orderData.order_id,
      price: orderData.final_price,
      delivery_mode: orderData.delivery_mode,
      meetup_place: orderData.meetup_place,
      meetup_time: orderData.meetup_time,
      address_id: orderData.address_id,
      remark: orderData.remark,
      conversation_id: currentConversation.value.id
    });

    if (response.success) {
      const confirmedOrderData = {
        ...orderData,
        status: 'confirmed',
        order_id: response.data.order_id
      };

      const msgResponse = await messageApi.sendMessage({
        conversation_id: currentConversation.value.id,
        receiver_id: currentConversation.value.buyer_id,
        content: JSON.stringify(confirmedOrderData),
        type: 'order'
      });

      toast.success('订单已确认');

      // 立即更新会话列表
      const convIndex = conversations.value.findIndex(c => c.id === currentConversation.value.id);
      if (convIndex !== -1) {
        conversations.value[convIndex].last_message = JSON.stringify(confirmedOrderData);
        conversations.value[convIndex].last_message_time = new Date().toISOString();

        const conv = conversations.value.splice(convIndex, 1)[0];
        conversations.value.unshift(conv);
      }

      // 添加消息到列表
      if (msgResponse.message) {
        messages.value.push(msgResponse.message);
        nextTick(() => scrollToBottom());
      }
    }
  } catch (error) {
    console.error('确认订单失败:', error);
    toast.error('确认订单失败');
  }
};

// 取消订单
// 关键：只发一条 rejected 消息是「假取消」——订单行仍 pending、商品仍 reserved。
// 所以先找到这笔订单并真正调用取消接口，成功后才回写会话消息。
const findCancellableOrder = async (orderData) => {
  // 1) 消息里已带订单号（卖家确认后）
  if (orderData?.order_id) {
    try {
      const res = await getOrderById(orderData.order_id);
      const order = res?.data || res;
      if (order?.id) return order;
    } catch (error) {
      console.warn('按订单号查询失败，回退到列表匹配', error);
    }
  }

  // 2) 消息没带订单号：从我的订单里按「商品 + 进行中状态」匹配
  const role = isSeller.value ? 'seller' : 'buyer';
  try {
    const res = await getMyOrders(role);
    const list = res?.data || res?.orders || [];
    const productId = Number(orderData?.product_id);
    const candidates = (Array.isArray(list) ? list : []).filter(
      (order) =>
        Number(order.product_id) === productId &&
        ['pending', 'confirmed'].includes(order.status)
    );
    if (!candidates.length) return null;
    // 同一商品可能有多笔历史订单，取最新一笔
    return candidates.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
  } catch (error) {
    console.warn('查询进行中订单失败', error);
    return null;
  }
};

const handleCancelOrder = async (orderData) => {
  const rejectedOrderData = {
    ...orderData,
    status: 'rejected'
  };

  try {
    // 先真正取消订单（释放商品预留），失败就不发消息，避免状态与实际不符
    const activeOrder = await findCancellableOrder(orderData);
    if (activeOrder?.id) {
      await cancelOrder(activeOrder.id);
    }

    const response = await messageApi.sendMessage({
      conversation_id: currentConversation.value.id,
      receiver_id: isSeller.value ? currentConversation.value.buyer_id : currentConversation.value.seller_id,
      content: JSON.stringify(rejectedOrderData),
      type: 'order'
    });

    toast.success('订单已取消');

    // 商品回到在售，恢复「发起交易」按钮
    if (currentConversation.value) {
      currentConversation.value.product_status = 'available';
    }
    const convItem = conversations.value.find(c => c.id === currentConversation.value.id);
    if (convItem) convItem.product_status = 'available';
    
    // 立即更新会话列表
    const convIndex = conversations.value.findIndex(c => c.id === currentConversation.value.id);
    if (convIndex !== -1) {
      conversations.value[convIndex].last_message = JSON.stringify(rejectedOrderData);
      conversations.value[convIndex].last_message_time = new Date().toISOString();
      
      const conv = conversations.value.splice(convIndex, 1)[0];
      conversations.value.unshift(conv);
    }
    
    // 添加消息到列表
    if (response.message) {
      messages.value.push(response.message);
      nextTick(() => scrollToBottom());
    }
  } catch (error) {
    console.error('取消订单失败:', error);
    toast.error(error?.response?.data?.message || '取消订单失败，请稍后重试');
  }
};

// 查看订单详情：直接打开订单详情弹窗（此前只跳个人中心，弹窗一直是死代码）
const handleViewOrder = async (orderId) => {
  if (!orderId) {
    // 没有订单号时退回个人中心订单列表
    const isBuyer = currentConversation.value?.buyer_id === currentUserId.value;
    router.push({ name: 'Profile', query: { menu: 'orders', tab: isBuyer ? 'bought' : 'sold' } });
    return;
  }
  try {
    const res = await getOrderById(orderId);
    const order = res?.data || res;
    if (!order?.id) {
      toast.error('订单不存在或无权查看');
      return;
    }
    selectedOrderDetail.value = order;
    showOrderDetailDialog.value = true;
  } catch (error) {
    console.error('加载订单详情失败:', error);
    toast.error(error?.response?.data?.message || '加载订单详情失败');
  }
};

// 订单状态在弹窗内被改变（取消/确认/评价）后，刷新详情与商品状态
const handleOrderDetailUpdated = async () => {
  const id = selectedOrderDetail.value?.id;
  if (id) {
    try {
      const res = await getOrderById(id);
      const order = res?.data || res;
      if (order?.id) selectedOrderDetail.value = order;
    } catch (error) {
      console.warn('刷新订单详情失败', error);
    }
  }
  await loadConversations();
  if (currentConversation.value) {
    const fresh = conversations.value.find(c => c.id === currentConversation.value.id);
    if (fresh) currentConversation.value.product_status = fresh.product_status;
  }
};

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile);
  document.removeEventListener('click', handleGlobalClickForMenu);
  document.removeEventListener('keydown', handleKeydownForMenu);
  
  // 移除事件监听
  socketService.off('new_message', handleNewMessage);
  socketService.off('message_sent', handleMessageSent);
  socketService.off('unread_count_updated', handleUnreadCountUpdated);
  socketService.off('user_typing', handleUserTyping);
  socketService.off('user_stop_typing', handleUserStopTyping);
  socketService.off('messages_read', handleMessagesRead);
  socketService.off('system_notification', handleSystemNotificationPush);
  
  clearTimeout(typingTimeout);
});

// 监听当前会话变化,重置输入状态
watch(currentConversation, () => {
  isTyping.value = false;
});
</script>

<style scoped>
/* ============ 两栏骨架 ============ */
.messages-container {
  display: flex;
  gap: 16px;
  height: calc(100vh - 80px - env(safe-area-inset-top, 0px));
  height: calc(100dvh - 80px - env(safe-area-inset-top, 0px));
  max-width: none;
  margin: 0;
  padding: 16px var(--shell-pad);
  background: var(--bg);
  box-sizing: border-box;
}

/* ============ 会话栏 ============ */
.inbox {
  width: 324px;
  flex-shrink: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
}

.inbox-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 18px 12px;
}

.inbox-head h1 {
  margin: 0;
  color: var(--ink);
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.inbox-feedback {
  margin-left: auto;
  padding: 4px 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--text-3);
  font-size: 11.5px;
  text-decoration: none;
  white-space: nowrap;
}
.inbox-feedback:hover { color: var(--ink); border-color: var(--line-strong); }

.inbox-badge {
  min-width: 24px;
  height: 24px;
  padding: 0 8px;
  display: grid;
  place-items: center;
  background: var(--primary);
  border-radius: var(--radius-full);
  color: var(--on-primary);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.badge-pop-enter-active { transition: transform 0.24s var(--ease-out-back), opacity 0.18s ease; }
.badge-pop-leave-active { transition: transform 0.16s ease, opacity 0.16s ease; }
.badge-pop-enter-from,
.badge-pop-leave-to { opacity: 0; transform: scale(0.6); }

.inbox-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 0 10px 12px;
}

.inbox-list.is-empty { justify-content: center; }

/* 会话行 */
.thread {
  position: relative;
  font-family: inherit;
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 10px;
  background: transparent;
  border: 0;
  border-radius: var(--radius-lg);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease);
}

.thread:hover { background: var(--cream-1); }

.thread.active { background: var(--cream-2); }

.thread-avatar {
  position: relative;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}

.thread-avatar > img {
  width: 44px;
  height: 44px;
  object-fit: cover;
  border-radius: var(--radius-full);
  background: var(--cream-2);
}

.thread-thumb {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 21px;
  height: 21px;
  overflow: hidden;
  background: var(--card);
  border: 2px solid var(--card);
  border-radius: 6px;
  box-shadow: var(--shadow-sm);
}

.thread-thumb img { width: 100%; height: 100%; object-fit: cover; }

.thread-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.thread-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.thread-top b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
}

.thread-top time {
  flex-shrink: 0;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.thread-msg {
  overflow: hidden;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thread.active .thread-msg { color: var(--ink); }

.thread-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding-top: 1px;
}

.thread-price {
  flex-shrink: 0;
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.thread-title {
  min-width: 0;
  overflow: hidden;
  color: var(--text-4);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thread-unread {
  position: absolute;
  right: 10px;
  bottom: 12px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  display: grid;
  place-items: center;
  background: var(--primary);
  border-radius: var(--radius-full);
  color: var(--on-primary);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
}

.thread:has(.thread-unread) .thread-sub { padding-right: 26px; }

.thread--system:has(.thread-unread) .thread-msg { padding-right: 26px; }

/* 空会话栏 */
.inbox-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 18px 34px;
  text-align: center;
}

.empty-mark {
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  margin-bottom: 6px;
  background: var(--cream-1);
  border-radius: var(--radius-lg);
  color: var(--text-2);
}

.empty-mark svg { width: 28px; height: 28px; }

.empty-title {
  margin: 0;
  color: var(--ink);
  font-size: 17px;
  font-weight: 600;
}

.empty-action {
  min-height: 40px;
  margin-top: 8px;
  padding: 0 20px;
  font-size: 13px;
}

/* ============ 聊天台 ============ */
.chat {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
}

.chat-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  flex-shrink: 0;
}

.chat-avatar {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  object-fit: cover;
  background: var(--cream-2);
  border-radius: var(--radius-full);
}

.chat-who {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex-shrink: 0;
}

.chat-who b {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
}

/* 商品胶囊 */
.product-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 320px;
  margin-left: 6px;
  padding: 4px 12px 4px 4px;
  background: var(--cream-1);
  border: 0;
  border-radius: var(--radius-full);
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease);
}

.product-pill:hover { background: var(--cream-2); }

.product-pill img {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: var(--radius-full);
}

.pill-price {
  flex-shrink: 0;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.pill-title {
  min-width: 0;
  overflow: hidden;
  color: var(--text-2);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.more-wrap { position: relative; margin-left: auto; flex-shrink: 0; }

.icon-btn {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), color var(--transition-base) var(--fish-ease);
}

.icon-btn svg { width: 19px; height: 19px; }

.icon-btn:hover { background: var(--cream-1); color: var(--ink); }

.more-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  z-index: 30;
  min-width: 160px;
  padding: 6px;
  background: var(--card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

.more-menu-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 38px;
  padding: 0 10px;
  background: none;
  border: 0;
  border-radius: var(--radius-sm);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.more-menu-item svg { width: 16px; height: 16px; flex-shrink: 0; }
.more-menu-item:hover { background: var(--cream-1); }
.more-menu-item.is-danger { color: var(--danger); }
.more-menu-item.is-danger:hover { background: var(--danger-bg); }

.menu-pop-enter-active { transition: opacity 0.18s ease, transform 0.22s var(--ease-out-expo); }
.menu-pop-leave-active { transition: opacity 0.14s ease, transform 0.14s ease; }
.menu-pop-enter-from,
.menu-pop-leave-to { opacity: 0; transform: translateY(-6px) scale(0.97); }

/* ============ 消息流 ============ */
.stream {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px 20px 8px;
  scrollbar-gutter: stable;
}

.stream-loading {
  display: flex;
  justify-content: center;
  gap: 5px;
  padding: 18px 0;
}

.stream-loading .dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-full);
  background: var(--text-3);
  animation: loadBounce 1.1s ease-in-out infinite;
}

.stream-loading .dot:nth-child(2) { animation-delay: 0.12s; }
.stream-loading .dot:nth-child(3) { animation-delay: 0.24s; }

@keyframes loadBounce {
  0%, 70%, 100% { transform: translateY(0); opacity: 0.45; }
  35% { transform: translateY(-5px); opacity: 1; }
}

.day-chip {
  display: flex;
  justify-content: center;
  margin: 18px 0 10px;
}

.day-chip span {
  padding: 4px 11px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--text-3);
  font-size: 10.5px;
  font-weight: 500;
}

.msg {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  margin-top: 2px;
  --tilt: -0.5deg;
  /* 落纸：气泡从略偏的角度压下来，落定时回正 */
  animation: noteDrop 0.34s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--m-i, 0) * 22ms);
}

.msg.mine { flex-direction: row-reverse; --tilt: 0.5deg; }

.msg:not(.no-avatar) { margin-top: 14px; }

@keyframes noteDrop {
  from { opacity: 0; transform: translateY(10px) rotate(var(--tilt)) scale(0.985); }
  to { opacity: 1; transform: translateY(0) rotate(0deg) scale(1); }
}

.msg-avatar {
  width: 32px;
  flex-shrink: 0;
  padding-top: 1px;
}

.msg.mine .msg-avatar { display: none; }

.msg-avatar img {
  width: 32px;
  height: 32px;
  object-fit: cover;
  background: var(--cream-2);
  border-radius: var(--radius-full);
}

.msg-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: min(72%, 540px);
  min-width: 0;
}

.msg.mine .msg-main { align-items: flex-end; }

.msg.is-order .msg-main { max-width: min(88%, 620px); width: 100%; }

.bubble {
  padding: 9px 14px 10px;
  background: var(--cream-1);
  border-radius: 4px 18px 18px 18px;
  color: var(--ink);
  font-size: 14px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg.mine .bubble {
  background: var(--primary-2);
  border-radius: 18px 4px 18px 18px;
  color: var(--on-primary);
}

/* 图片气泡：不套文字气泡的底色与内边距，只留图片本体 */
.bubble.bubble-image {
  padding: 0;
  border: 0;
  background: none;
  line-height: 0;
  cursor: zoom-in;
}

.bubble-image img {
  display: block;
  width: auto;
  height: auto;
  max-width: min(220px, 58vw);
  max-height: 260px;
  object-fit: cover;
  border-radius: 14px;
  background: var(--cream-2);
}

.msg.mine .bubble.bubble-image {
  background: none;
  border-radius: 14px;
}

.msg-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
}

.msg.mine .msg-meta { justify-content: flex-end; }

.read { font-family: var(--font-body); font-weight: 500; }
.read.done { color: var(--success); }

/* 正在输入 */
.typing {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 4px 6px 41px;
  color: var(--text-3);
  font-size: 11.5px;
}

.typing-dots { display: inline-flex; gap: 3px; }

.typing-dots i {
  width: 5px;
  height: 5px;
  border-radius: var(--radius-full);
  background: var(--text-3);
  animation: typingBounce 1.15s ease-in-out infinite;
}

.typing-dots i:nth-child(2) { animation-delay: 0.14s; }
.typing-dots i:nth-child(3) { animation-delay: 0.28s; }

@keyframes typingBounce {
  0%, 65%, 100% { transform: translateY(0); opacity: 0.5; }
  32% { transform: translateY(-4px); opacity: 1; }
}

/* 回到最新 */
.to-latest {
  position: absolute;
  right: 22px;
  bottom: 96px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 13px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow);
  color: var(--ink);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.to-latest svg { width: 13px; height: 13px; }

.latest-pop-enter-active { transition: opacity 0.2s ease, transform 0.24s var(--ease-out-expo); }
.latest-pop-leave-active { transition: opacity 0.14s ease, transform 0.14s ease; }
.latest-pop-enter-from,
.latest-pop-leave-to { opacity: 0; transform: translateY(8px); }

/* ============ 输入坞 ============ */
.composer {
  flex-shrink: 0;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 6px 14px 14px;
}

.order-entry {
  flex-shrink: 0;
  height: 44px;
  padding: 0 15px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--cream-1);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), opacity var(--transition-base) var(--fish-ease);
}

.order-entry .yen {
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 600;
}

.order-entry:hover:not(:disabled) { background: var(--cream-2); }

.order-entry.is-off {
  background: transparent;
  color: var(--text-4);
  cursor: default;
}

.composer-box {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding: 4px 4px 4px 14px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: 22px;
  transition: border-color var(--transition-base) var(--fish-ease), box-shadow var(--transition-base) var(--fish-ease);
}

.composer-box:focus-within {
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-1);
}

.composer-box textarea {
  flex: 1;
  min-width: 0;
  min-height: 36px;
  max-height: 120px;
  padding: 8px 0;
  background: transparent;
  border: 0;
  outline: none;
  resize: none;
  color: var(--ink);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
}

.composer-box textarea::placeholder { color: var(--text-4); }

/* 发图片入口：与输入框同高的小圆钮，上传中换成转圈 */
.pick-image {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin-bottom: 3px;
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-3);
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), color var(--transition-base) var(--fish-ease);
}

.pick-image:hover:not(:disabled) {
  background: var(--cream-1);
  color: var(--ink);
}

.pick-image:disabled {
  cursor: default;
  color: var(--text-4);
}

.pick-image svg {
  width: 19px;
  height: 19px;
}

.pick-image-input { display: none; }

.pick-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--line-strong);
  border-top-color: var(--ink);
  border-radius: 50%;
  animation: pickSpin 0.7s linear infinite;
}

@keyframes pickSpin {
  to { transform: rotate(360deg); }
}

/* 图片大图预览：点空白或右上角关闭 */
.chat-preview {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(18 18 18 / 46%);
  backdrop-filter: blur(10px) saturate(118%);
  -webkit-backdrop-filter: blur(10px) saturate(118%);
}

.chat-preview img {
  max-width: 92vw;
  max-height: 86vh;
  border-radius: 16px;
  box-shadow: var(--shadow-lg);
}

.chat-preview-close {
  position: absolute;
  top: 20px;
  right: 20px;
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  background: var(--card);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--ink);
  cursor: pointer;
}

.chat-preview-close svg {
  width: 18px;
  height: 18px;
}

.preview-fade-enter-active,
.preview-fade-leave-active {
  transition: opacity 0.18s var(--fish-ease);
}

.preview-fade-enter-from,
.preview-fade-leave-to {
  opacity: 0;
}

.send {
  flex-shrink: 0;
  height: 38px;
  padding: 0 15px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: var(--primary);
  border: 0;
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-primary);
  color: var(--on-primary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), transform var(--transition-base) var(--fish-ease),
    box-shadow var(--transition-base) var(--fish-ease);
}

.send svg { width: 14px; height: 14px; }
.send:hover:not(:disabled) { background: var(--primary-2); box-shadow: var(--shadow-primary-hover); }
.send:active:not(:disabled) { transform: translateY(1px); box-shadow: none; }

.send:disabled {
  background: var(--cream-2);
  box-shadow: none;
  color: var(--text-4);
  cursor: default;
}

/* ============ 空台 ============ */
.chat-blank {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
}

.blank-mark {
  width: 80px;
  height: 80px;
  display: grid;
  place-items: center;
  margin-bottom: 8px;
  background: var(--cream-1);
  border-radius: var(--radius-xl);
  color: var(--text-2);
}

.blank-mark svg { width: 34px; height: 34px; }

.blank-title {
  margin: 0;
  color: var(--ink);
  font-size: 19px;
  font-weight: 600;
}

/* ============ 平板 ============ */
@media (max-width: 1080px) {
  .messages-container { padding: 12px 18px; gap: 14px; }
  .inbox { width: 286px; }
  .pill-title { max-width: 110px; }
}

/* ============ 手机：列表与对话两页推拉 ============ */
@media (max-width: 767px) {
  .messages-container {
    position: relative;
    display: block;
    height: calc(100dvh - 60px - var(--mobile-nav-space, 76px) - env(safe-area-inset-top, 0px));
    padding: 0;
    overflow: hidden;
  }

  .inbox {
    width: 100%;
    height: 100%;
    background: var(--bg);
    border-radius: 0;
    box-shadow: none;
    transition: transform 0.34s var(--ease-out-expo), opacity 0.28s ease;
  }

  .inbox-head { padding: 14px 16px 8px; }
  .inbox-head h1 { font-size: 26px; }
  .inbox-list { padding: 0 8px 16px; gap: 0; }

  .thread { padding: 10px; border-radius: var(--radius-lg); }

  .chat {
    position: absolute;
    inset: 0;
    z-index: 5;
    border-radius: 0;
    box-shadow: none;
    background: var(--bg);
    transform: translateX(100%);
    transition: transform 0.34s var(--ease-out-expo);
    will-change: transform;
  }

  .messages-container.chat-open .chat { transform: translateX(0); }
  .messages-container.chat-open .inbox { transform: translateX(-16%); opacity: 0.3; }

  .chat-head { padding: 8px 10px 8px 6px; gap: 8px; }
  .chat-head .icon-btn { width: 44px; height: 44px; }
  .chat-avatar { width: 36px; height: 36px; }
  .chat-who b { font-size: 13.5px; }

  .product-pill {
    max-width: 42%;
    margin-left: 2px;
    padding: 3px 10px 3px 3px;
    gap: 6px;
  }

  .product-pill img { width: 26px; height: 26px; }
  .pill-price { font-size: 11.5px; }
  .pill-title { display: none; }

  .stream {
    margin: 0 8px;
    padding: 2px 8px 8px;
    background: var(--cream-1);
    border-radius: var(--radius-lg);
  }

  .msg-main { max-width: 78%; }
  .msg.is-order .msg-main { max-width: 92%; }
  .bubble { font-size: 14px; padding: 8px 12px 9px; background: var(--card); }
  .msg.mine .bubble { background: var(--primary-2); }

  .composer { padding: 8px 8px 10px; gap: 6px; }

  .order-entry {
    height: 42px;
    padding: 0 11px;
    font-size: 12px;
  }

  .composer-box { padding-left: 12px; }
  .composer-box textarea { font-size: 15px; }

  .send { height: 36px; padding: 0 13px; }
  .send span { display: none; }

  .to-latest { right: 14px; bottom: 82px; }

  .blank-mark { width: 68px; height: 68px; }
}

@media (prefers-reduced-motion: reduce) {
  .msg,
  .stream-loading .dot,
  .typing-dots i {
    animation: none !important;
  }
  .chat,
  .inbox { transition: none !important; }
}

/* ============ 系统通知与平台公告面板 ============ */
.thread--system {
  margin-bottom: 6px;
  background: var(--cream-1);
}

.thread--system:hover {
  background: var(--cream-2);
}

.thread-avatar--system {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: var(--primary-3, rgba(255, 56, 92, 0.1));
  color: var(--primary);
  flex-shrink: 0;
}

.thread-avatar--system svg {
  width: 21px;
  height: 21px;
}

.sys-head-icon {
  width: 38px;
  height: 38px;
  border-radius: 12px;
}

.sys-read-all-btn {
  margin-left: auto;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.sys-read-all-btn:hover {
  background: var(--cream-1);
  border-color: var(--primary);
  color: var(--primary);
}

.sys-filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  overflow-x: auto;
  flex-shrink: 0;
  background: var(--cream-1);
}

.sys-filter-pill {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.18s ease;
}

.sys-filter-pill:hover {
  border-color: var(--line-strong);
  color: var(--ink);
}

.sys-filter-pill.active {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--card);
}

.sys-stream {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sys-empty {
  margin: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 40px 20px;
  text-align: center;
}

.sys-empty-mark {
  width: 72px;
  height: 72px;
  margin-bottom: 2px;
}

.sys-card {
  padding: 15px 18px;
  border-radius: 14px;
  background: var(--cream-1);
  border: 0;
  transition: background-color 0.2s ease, box-shadow 0.2s ease;
  cursor: pointer;
}

.sys-card:hover {
  background: var(--card);
  box-shadow: var(--shadow-soft);
}

.sys-card.is-unread {
  background: var(--card);
  box-shadow: var(--shadow-sm);
}

.sys-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.sys-card-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.sys-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: var(--cream-2);
  color: var(--text-2);
}

.sys-badge--pin {
  background: var(--ink);
  color: var(--card);
}

.sys-badge--broadcast {
  background: #eef4ff;
  color: #1d4ed8;
}

.sys-badge--phone_reminder,
.sys-badge--order_dispute {
  background: var(--danger-bg);
  color: var(--danger);
}

.sys-badge--account_security,
.sys-badge--profile_issue,
.sys-badge--review_issue,
.sys-badge--product_issue {
  background: #fff5e5;
  color: #9a4d09;
}

.sys-unread-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--primary);
}

.sys-card-time {
  font-size: 12px;
  color: var(--text-4);
  white-space: nowrap;
}

.sys-card-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
  line-height: 1.4;
}

.sys-card-body {
  margin: 0;
  max-width: 72ch;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--text-2);
  white-space: pre-wrap;
  word-break: break-word;
}

.sys-card-foot {
  margin-top: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.sys-card-sender {
  margin-right: auto;
  font-size: 12px;
  color: var(--text-4);
}

.sys-card-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.sys-link-btn {
  border: none;
  background: none;
  padding: 4px 6px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.sys-link-btn:hover {
  color: var(--ink);
}

.sys-action-btn {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--primary);
  background: var(--primary-3, rgba(255, 56, 92, 0.08));
  color: var(--primary);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.18s ease;
}

.sys-action-btn:hover {
  background: var(--primary);
  color: var(--on-primary, #fff);
}
</style>
