<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>用户管理</h1>
        <p class="page-sub">检索用户账号、手机绑定、风险标签与后台处置记录。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>账号状态</span>
          <AdminSelect v-model="phoneFilter" class="filter-select" aria-label="手机号筛选" @change="reload(1)">
            <option value="all">全部账号</option>
            <option value="unbound">未绑手机（倒计时）</option>
            <option value="bound">已绑手机</option>
            <option value="deactivated">已注销</option>
          </AdminSelect>
        </label>
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput
            v-model="search"
            type="search"
            class="search-input"
            placeholder="用户名 / 邮箱 / 手机号 / IP"
            aria-label="搜索用户"
          />
        </label>
        <div class="filter-actions">
          <AdminButton type="submit" class="btn-primary">查询</AdminButton>
        </div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="用户列表" :total="total">
        <template v-if="isSuperAdmin" #actions>
          <AdminButton type="button" class="btn-primary" @click="openForm()">+ 新增用户</AdminButton>
        </template>
      </AdminTableBar>
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>用户</th>
            <th>邮箱 / 手机号</th>
            <th>角色</th>
            <th>状态</th>
            <th>商品 / 订单</th>
            <th>注册时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in items" :key="u.id">
            <td class="mono">{{ u.id }}</td>
            <td>
              <div class="user-cell">
                <img :src="resolveAvatar(u.avatar, u.username)" alt="" class="cell-avatar" />
                <div>
                  <span class="cell-name">{{ u.username }}</span>
                  <div v-if="(u.same_ip_count > 1 || u.same_device_count > 1 || activeRestrictionLabels(u).length)" class="risk-tags">
                    <span v-if="u.same_device_count > 1" class="risk-pill">同设备 {{ u.same_device_count }} 号</span>
                    <span v-if="u.same_ip_count > 1" class="risk-pill">同 IP {{ u.same_ip_count }} 号</span>
                    <span v-if="activeRestrictionLabels(u).length" class="risk-pill">{{ activeRestrictionLabels(u).join(' / ') }}</span>
                  </div>
                </div>
              </div>
            </td>
            <td class="muted">
              <div>{{ u.email }}</div>
              <div class="phone-line mono">
                <span v-if="u.phone">{{ u.phone }}</span>
                <span v-else-if="u.role === 'user' && u.status === 'active'" class="phone-warn">
                  未绑手机{{ remainDeadlineText(u.phone_deadline) }}
                </span>
                <span v-else>—</span>
              </div>
            </td>
            <td>
              <span class="chip">
                <i class="dot" :class="roleDot(u.role)" />
                {{ roleLabel(u.role) }}
              </span>
            </td>
            <td>
              <span class="chip">
                <i class="dot" :class="statusDot(u.status)" />
                {{ statusLabel(u.status) }}
              </span>
            </td>
            <td class="mono">{{ u.product_count }} / {{ u.order_count }}</td>
            <td class="muted">{{ formatDate(u.created_at) }}</td>
            <td>
              <div class="op-cell">
                <AdminButton type="button" class="op-btn" @click="openDetail(u)">详情</AdminButton>
                <AdminRowMenu v-if="hasRowActions(u)">
                  <template v-if="u.id !== currentUserId">
                    <AdminButton v-if="isSuperAdmin" type="button" role="menuitem" class="row-menu-item" @click="openForm(u)">编辑资料</AdminButton>
                    <AdminButton v-if="isSuperAdmin || u.role !== 'super_admin'" type="button" role="menuitem" class="row-menu-item" @click="handleResetPassword(u)">重置密码</AdminButton>
                    <AdminButton type="button" role="menuitem" class="row-menu-item" @click="openNotifyModal(u)">发通知</AdminButton>
                    <AdminButton v-if="isSuperAdmin" type="button" role="menuitem" class="row-menu-item danger" @click="handleDelete(u)">删除用户</AdminButton>
                  </template>
                  <template v-if="u.role === 'user'">
                    <AdminButton v-if="isSuperAdmin && u.status === 'deactivated'" type="button" role="menuitem" class="row-menu-item" @click="restoreUser(u)">
                      恢复账号
                    </AdminButton>
                    <AdminButton v-else-if="isSuperAdmin" type="button" role="menuitem" class="row-menu-item danger" @click="openDisposal(u)">
                      账号处置
                    </AdminButton>
                    <AdminButton v-if="isSuperAdmin && u.status === 'active'" type="button" role="menuitem" class="row-menu-item" @click="toggleAdmin(u)">设为管理员</AdminButton>
                  </template>
                  <template v-else-if="u.role === 'admin' && isSuperAdmin && u.id !== currentUserId">
                    <AdminButton type="button" role="menuitem" class="row-menu-item danger" @click="toggleAdmin(u)">撤销管理员</AdminButton>
                  </template>
                </AdminRowMenu>
                <span v-else-if="u.id === currentUserId" class="muted">当前账号</span>
              </div>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="8" class="empty">没有匹配的用户</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 手机端卡片视图：390px 下表格列放不下，换卡片保证管理动作可达 -->
    <div class="user-cards">
      <article v-for="u in items" :key="'c' + u.id" class="ucard">
        <header class="ucard-head">
          <img :src="resolveAvatar(u.avatar, u.username)" alt="" class="cell-avatar" />
          <div class="ucard-id">
            <b>{{ u.username }}</b>
            <span class="muted mono">#{{ u.id }} · {{ u.email }}</span>
          </div>
        </header>
        <div class="ucard-meta">
          <span class="chip">
            <i class="dot" :class="roleDot(u.role)" />
            {{ roleLabel(u.role) }}
          </span>
          <span class="chip">
            <i class="dot" :class="statusDot(u.status)" />
            {{ statusLabel(u.status) }}
          </span>
          <span class="mono muted">商品 {{ u.product_count }} / 订单 {{ u.order_count }}</span>
        </div>
        <div class="op-cell">
          <AdminButton type="button" class="op-btn" @click="openDetail(u)">详情</AdminButton>
          <AdminRowMenu v-if="hasRowActions(u)">
            <template v-if="u.id !== currentUserId">
              <AdminButton v-if="isSuperAdmin" type="button" role="menuitem" class="row-menu-item" @click="openForm(u)">编辑资料</AdminButton>
              <AdminButton v-if="isSuperAdmin || u.role !== 'super_admin'" type="button" role="menuitem" class="row-menu-item" @click="handleResetPassword(u)">重置密码</AdminButton>
              <AdminButton type="button" role="menuitem" class="row-menu-item" @click="openNotifyModal(u)">发通知</AdminButton>
              <AdminButton v-if="isSuperAdmin" type="button" role="menuitem" class="row-menu-item danger" @click="handleDelete(u)">删除用户</AdminButton>
            </template>
            <template v-if="u.role === 'user'">
              <AdminButton v-if="isSuperAdmin && u.status === 'deactivated'" type="button" role="menuitem" class="row-menu-item" @click="restoreUser(u)">
                恢复账号
              </AdminButton>
              <AdminButton v-else-if="isSuperAdmin" type="button" role="menuitem" class="row-menu-item danger" @click="openDisposal(u)">
                账号处置
              </AdminButton>
              <AdminButton v-if="isSuperAdmin && u.status === 'active'" type="button" role="menuitem" class="row-menu-item" @click="toggleAdmin(u)">设为管理员</AdminButton>
            </template>
            <template v-else-if="u.role === 'admin' && isSuperAdmin && u.id !== currentUserId">
              <AdminButton type="button" role="menuitem" class="row-menu-item danger" @click="toggleAdmin(u)">撤销管理员</AdminButton>
            </template>
          </AdminRowMenu>
          <span v-else-if="u.id === currentUserId" class="muted">当前账号</span>
        </div>
      </article>
      <p v-if="!items.length && !loading" class="muted" style="text-align: center">没有匹配的用户</p>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 个用户</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <!-- 用户详情居中双栏弹窗 -->
    <AdminDrawer
      :open="!!detail"
      size="lg"
      :title="detail ? `用户 · ${detail.user.username}` : '用户详情'"
      @close="detail = null"
    >
      <template v-if="detail" #header-badge>
        <span
          class="modal-badge"
          :class="detail.user.status === 'active' ? 'modal-badge--ok' : 'modal-badge--danger'"
        >
          {{ detail.user.role === 'super_admin' ? '超级管理员' : detail.user.role === 'admin' ? '管理员' : detail.user.role === 'moderator' ? '版主' : '普通用户' }} · {{ statusLabel(detail.user.status) }}
        </span>
      </template>

      <template v-if="detail">
        <div class="modal-split modal-split--equal">
          <div>
            <div class="drawer-sec modal-soft-card">
              <div class="user-cell" style="gap: 14px">
                <img :src="resolveAvatar(detail.user.avatar, detail.user.username)" alt="" class="cell-avatar" style="width: 50px; height: 50px" />
                <div style="min-width: 0">
                  <div class="cell-name" style="font-size: 16px">{{ detail.user.username }}</div>
                  <div class="muted" style="font-size: 12.5px; word-break: break-all">{{ detail.user.email }}</div>
                </div>
              </div>
            </div>

            <div class="drawer-sec">
              <h3>账号概览与风控</h3>
              <div class="kv"><span class="k">手机号</span><span class="v plain mono">{{ detail.user.phone || '未绑定' }}</span></div>
              <div v-if="!detail.user.phone && detail.user.phone_deadline" class="kv">
                <span class="k">注销截止</span>
                <span class="v plain mono" style="color: var(--ad-danger)">{{ formatFull(detail.user.phone_deadline) }}</span>
              </div>
              <div v-if="detail.user.deactivated_at" class="kv">
                <span class="k">注销时间</span>
                <span class="v plain mono">{{ formatFull(detail.user.deactivated_at) }}</span>
              </div>
              <div v-if="detail.user.deactivated_reason" class="kv">
                <span class="k">注销原因</span>
                <span class="v plain">{{ detail.user.deactivated_reason }}</span>
              </div>
              <div class="kv"><span class="k">注册 IP</span><span class="v plain mono">{{ detail.user.register_ip || '—' }}<template v-if="detail.user.same_ip_count > 1">（同 IP {{ detail.user.same_ip_count }} 号）</template></span></div>
              <div class="kv"><span class="k">设备指纹</span><span class="v plain mono">{{ detail.user.device_fingerprint ? detail.user.device_fingerprint.slice(0, 18) + '…' : '—' }}<template v-if="detail.user.same_device_count > 1">（同设备 {{ detail.user.same_device_count }} 号）</template></span></div>
              <div class="kv"><span class="k">在售商品</span><span class="v mono">{{ detail.stats.productCount }}</span></div>
              <div class="kv"><span class="k">卖出 / 买入</span><span class="v mono">{{ detail.stats.sellCount }} / {{ detail.stats.buyCount }}</span></div>
              <div class="kv"><span class="k">收到评价</span><span class="v">{{ detail.stats.reviewCount }} 条（均分 {{ detail.stats.avgRating || '—' }}）</span></div>
              <div class="kv"><span class="k">注册时间</span><span class="v plain mono">{{ formatFull(detail.user.created_at) }}</span></div>
            </div>

            <div v-if="detail.user.role === 'user' && detail.user.status !== 'deactivated'" class="drawer-sec">
              <h3>当前限制</h3>
              <div class="kv">
                <span class="k">封禁</span>
                <span class="v plain" :class="{ 'text-danger': detail.user.status === 'banned' }">
                  {{ detail.user.status === 'banned' ? restrictionText(detail.user.ban_until, detail.user.ban_reason) : '未封禁' }}
                </span>
              </div>
              <div class="kv">
                <span class="k">禁言</span>
                <span class="v plain">{{ restrictionText(detail.user.mute_until, detail.user.mute_reason) }}</span>
              </div>
              <div class="kv">
                <span class="k">禁止发布</span>
                <span class="v plain">{{ restrictionText(detail.user.publish_ban_until, detail.user.publish_ban_reason) }}</span>
              </div>
              <div v-if="isSuperAdmin" class="restriction-actions">
                <AdminButton type="button" class="btn-ghost" @click="openDisposal(detail.user)">调整账号处置</AdminButton>
              </div>
            </div>
          </div>

          <div>
            <div class="drawer-sec">
              <h3>最近商品</h3>
              <div class="mini-list">
                <div v-for="p in detail.recentProducts" :key="'p' + p.id" class="mini-item">
                  <span class="t">{{ p.title }}</span>
                  <span class="mono">¥{{ formatPrice(p.price) }} · {{ productStatusText(p.status) }}</span>
                </div>
                <div v-if="!detail.recentProducts.length" class="muted">暂无商品</div>
              </div>
            </div>

            <div class="drawer-sec">
              <h3>最近订单</h3>
              <div class="mini-list">
                <div v-for="o in detail.recentOrders" :key="'o' + o.id" class="mini-item">
                  <span class="t">{{ o.product_title || `订单 #${o.id}` }}</span>
                  <span class="mono">¥{{ formatPrice(o.price) }} · {{ orderStatusText(o.status) }}</span>
                </div>
                <div v-if="!detail.recentOrders.length" class="muted">暂无订单</div>
              </div>
            </div>

            <div class="drawer-sec">
              <h3>最近收到的评价</h3>
              <div class="mini-list">
                <div v-for="r in detail.recentReviews" :key="'r' + r.id" class="mini-item">
                  <span class="t">{{ r.content || '（无文字）' }}</span>
                  <span class="stars" aria-hidden="true">
                    <IslandIcon v-for="i in 5" :key="i" name="Star" :size="14" :class="{ off: i > r.rating }" />
                  </span>
                </div>
                <div v-if="!detail.recentReviews.length" class="muted">暂无评价</div>
              </div>
            </div>

            <div v-if="detail.user.role === 'user'" class="drawer-sec">
              <h3>信用分级</h3>
              <template v-if="userTrust">
                <div class="kv"><span class="k">当前等级</span><span class="v">{{ userTrust.trust_level_label }}</span></div>
                <div class="kv"><span class="k">超期未履行</span><span class="v mono">{{ userTrust.overdue_losses }} 次</span></div>
                <div class="trust-adjust">
                  <AdminSelect v-model="trustForm.to_level" class="filter-select" aria-label="调整为">
                    <option value="normal">信用正常</option>
                    <option value="warned">信用提醒</option>
                    <option value="restricted">交易受限</option>
                    <option value="dishonest">失信公示</option>
                  </AdminSelect>
                  <textarea
                    v-model="trustForm.reason"
                    rows="2"
                    maxlength="500"
                    class="trust-reason"
                    placeholder="调整理由（必填，5-500 字，用户可见并留审计）"
                  ></textarea>
                  <AdminButton
                    type="button"
                    class="btn-primary"
                    :disabled="trustForm.reason.trim().length < 5 || trustForm.to_level === userTrust.trust_level || trustSaving"
                    @click="adjustTrust"
                  >
                    {{ trustSaving ? '调整中…' : '调整等级' }}
                  </AdminButton>
                </div>
                <div class="mini-list trust-events">
                  <div v-for="e in userTrust.events.slice(0, 5)" :key="'t' + e.id" class="mini-item trust-event">
                    <span class="t">
                      {{ e.event_label }}：<span class="name-arrow">{{ e.from_label }}<IslandIcon name="ArrowRight" :size="11" aria-hidden="true" />{{ e.to_label }}</span>
                      <template v-if="e.reason"> · {{ e.reason }}</template>
                    </span>
                    <span class="muted mono">{{ formatFull(e.created_at) }}</span>
                  </div>
                  <div v-if="!userTrust.events.length" class="muted">暂无信用事件</div>
                </div>
              </template>
              <div v-else class="muted">信用信息加载中…</div>
            </div>
          </div>
        </div>
      </template>

      <template v-if="detail" #footer>
        <span class="muted">用户 ID #{{ detail.user.id }}</span>
        <div class="modal-foot-actions">
          <AdminButton
            v-if="detail.user.id !== currentUserId && (isSuperAdmin || detail.user.role !== 'super_admin')"
            type="button"
            class="btn-ghost"
            :disabled="isPresetAvatar(detail.user)"
            :title="isPresetAvatar(detail.user) ? '当前已是系统预设头像，无需重置' : '强制重置为预设头像并发送违规通知'"
            @click="handleResetAvatar(detail.user)"
          >
            {{ isPresetAvatar(detail.user) ? '头像已是预设' : '重置违规头像' }}
          </AdminButton>
          <AdminButton
            v-if="detail.user.id !== currentUserId && (isSuperAdmin || detail.user.role !== 'super_admin')"
            type="button"
            class="btn-ghost"
            @click="handleResetPassword(detail.user)"
          >
            重置为默认密码
          </AdminButton>
          <AdminButton
            v-if="detail.user.role === 'user' && detail.user.status === 'deactivated'"
            type="button"
            class="btn-primary"
            @click="restoreUser(detail.user)"
          >
            恢复账号
          </AdminButton>
          <AdminButton
            v-if="detail.user.id !== currentUserId"
            type="button"
            class="btn-ghost"
            @click="openNotifyModal(detail.user)"
          >
            发送系统消息
          </AdminButton>
          <AdminButton type="button" class="btn-ghost" @click="detail = null">关闭</AdminButton>
        </div>
      </template>
    </AdminDrawer>

    <!-- 账号处置：封号 / 禁言 / 禁止发布，仅超级管理员 -->
    <AdminDrawer
      :open="!!disposalTarget"
      size="sm"
      :title="disposalTarget ? `账号处置 · ${disposalTarget.username}` : '账号处置'"
      @close="disposalTarget = null"
    >
      <form v-if="disposalTarget" id="disposal-form" class="notify-form" @submit.prevent="submitDisposal">
        <label class="f-label">
          <span>处置类型</span>
          <AdminSelect v-model="disposalForm.type" class="filter-select full-w">
            <option value="ban">封号（禁止登录）</option>
            <option value="mute">禁言（仅限制私信）</option>
            <option value="publish">禁止发布（限制新建/编辑商品）</option>
          </AdminSelect>
        </label>
        <label class="f-label">
          <span>限制时长</span>
          <AdminSelect v-model="disposalForm.duration" class="filter-select full-w">
            <option value="1">1 小时</option>
            <option value="24">24 小时</option>
            <option value="168">7 天</option>
            <option value="720">30 天</option>
            <option value="0">永久</option>
            <option value="custom">自定义小时数</option>
          </AdminSelect>
        </label>
        <label v-if="disposalForm.duration === 'custom'" class="f-label">
          <span>自定义时长（小时，1-8760）</span>
          <AdminInput v-model="disposalForm.customHours" type="number" min="1" max="8760" class="ad-input" />
        </label>
        <label class="f-label">
          <span>处理原因（必填，4-200 字）</span>
          <textarea
            v-model="disposalForm.reason"
            class="ad-textarea"
            rows="4"
            maxlength="200"
            placeholder="写明违规事实，原因会随站内信和邮件发送给用户，并写入操作日志"
          />
        </label>
        <p class="email-fallback-tip">
          处置到期会自动解除并邮件通知。禁言只拦截站内私信，不影响订单纠纷留言与交易；禁止发布不影响已有商品管理和交易。
        </p>
      </form>

      <template #footer>
        <AdminButton
          v-if="disposalTarget?.status === 'banned'"
          type="button"
          class="btn-ghost"
          :disabled="disposalSaving"
          @click="liftDisposal('ban')"
        >解除封禁</AdminButton>
        <AdminButton
          v-if="hasMute(disposalTarget)"
          type="button"
          class="btn-ghost"
          :disabled="disposalSaving"
          @click="liftDisposal('mute')"
        >解除禁言</AdminButton>
        <AdminButton
          v-if="hasPublishBan(disposalTarget)"
          type="button"
          class="btn-ghost"
          :disabled="disposalSaving"
          @click="liftDisposal('publish')"
        >解除发布限制</AdminButton>
        <AdminButton type="button" class="btn-ghost" @click="disposalTarget = null">取消</AdminButton>
        <AdminButton type="submit" form="disposal-form" class="btn-primary" :disabled="disposalSaving || disposalForm.reason.trim().length < 4">
          {{ disposalSaving ? '处理中…' : '执行处置' }}
        </AdminButton>
      </template>
    </AdminDrawer>

    <!-- 向用户发送账号问题系统消息弹窗 -->
    <AdminDrawer
      :open="!!notifyTarget"
      size="md"
      :title="notifyTarget ? `发系统消息 · ${notifyTarget.username}` : '发系统消息'"
      @close="notifyTarget = null"
    >
      <div class="preset-bar" role="group" aria-label="快捷问题">
        <AdminButton
          v-for="tpl in USER_ISSUE_TEMPLATES"
          :key="tpl.label"
          type="button"
          class="tpl-btn"
          @click="applyUserIssue(tpl)"
        >
          {{ tpl.label }}
        </AdminButton>
      </div>

      <form id="user-notify-form" class="notify-form" @submit.prevent="submitUserNotify">
        <label class="f-label">
          <span>通知分类</span>
          <AdminSelect v-model="notifyForm.category" class="filter-select full-w">
            <option value="profile_issue">昵称/头像整改</option>
            <option value="phone_reminder">手机号绑定催办</option>
            <option value="account_security">账号安全警告</option>
            <option value="review_issue">评价违规提醒</option>
            <option value="general">其他系统通知</option>
          </AdminSelect>
        </label>
        <label class="f-label">
          <span>标题</span>
          <AdminInput v-model="notifyForm.title" type="text" class="ad-input" maxlength="120" required />
        </label>
        <label class="f-label">
          <span>正文内容</span>
          <textarea v-model="notifyForm.content" class="ad-textarea" rows="4" maxlength="1500" required />
        </label>
        <div v-if="notifyTarget && notifyTarget.status !== 'active'" class="email-fallback-tip">
          该账号当前为「{{ statusLabel(notifyTarget.status) }}」状态、无法登录系统，发送后将自动通过注册邮箱（{{ notifyTarget.email || '未设置' }}）送达。
        </div>
        <div v-else class="email-opt-box">
          <label class="check-label">
            <AdminCheckbox v-model="notifyForm.sendEmail" />
            <span>同步发送邮件至注册邮箱（{{ notifyTarget?.email || '未设置' }}）</span>
          </label>
        </div>
      </form>

      <template #footer>
        <AdminButton type="button" class="btn-ghost" @click="notifyTarget = null">取消</AdminButton>
        <AdminButton type="submit" form="user-notify-form" class="btn-primary" :disabled="notifying">
          {{ notifying ? '发送中...' : '发送系统消息' }}
        </AdminButton>
      </template>
    </AdminDrawer>

    <!-- 新增 / 编辑用户弹窗 -->
    <AdminDrawer
      :open="formOpen"
      size="md"
      :title="editingId ? `编辑用户 · #${editingId}` : '新增用户'"
      @close="formOpen = false"
    >
      <form id="user-form" class="notify-form" @submit.prevent="submitForm">
        <label class="f-label">
          <span>用户名 <em class="req">*</em></span>
          <AdminInput v-model="userForm.username" type="text" class="ad-input full-w" minlength="2" maxlength="50" required placeholder="2-50 个字符" />
        </label>
        <label class="f-label">
          <span>邮箱 <em class="req">*</em></span>
          <AdminInput v-model="userForm.email" type="email" class="ad-input full-w" maxlength="100" required placeholder="用于登录与账号通知" />
        </label>
        <label class="f-label">
          <span>手机号</span>
          <AdminInput v-model="userForm.phone" type="tel" class="ad-input full-w" maxlength="11" placeholder="选填，11 位真实手机号" />
        </label>
        <label class="f-label">
          <span>角色</span>
          <AdminSelect v-model="userForm.role" class="filter-select full-w">
            <option value="user">普通用户</option>
            <option value="admin">管理员</option>
          </AdminSelect>
        </label>
        <label v-if="!editingId" class="f-label">
          <span>初始密码 <em class="req">*</em></span>
          <AdminInput v-model="userForm.password" type="text" class="ad-input full-w" minlength="8" maxlength="64" required placeholder="至少 8 位" />
        </label>
        <label v-else class="f-label">
          <span>重置密码</span>
          <AdminInput v-model="userForm.password" type="text" class="ad-input full-w" maxlength="64" placeholder="留空表示不修改密码" />
        </label>
        <p class="form-hint">超级管理员身份不可由此变更；删除用户将级联移除其商品、订单与消息，操作全程留审计日志。</p>
      </form>

      <template #footer>
        <AdminButton type="button" class="btn-ghost" @click="formOpen = false">取消</AdminButton>
        <AdminButton type="submit" form="user-form" class="btn-primary" :disabled="formSaving">
          {{ formSaving ? '保存中...' : (editingId ? '保存修改' : '创建用户') }}
        </AdminButton>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import {
  listUsers,
  getUserDetail,
  createUser,
  updateUser,
  deleteUser,
  setUserStatus,
  setUserRole,
  setUserRestriction,
  clearUserRestriction,
  resetUserPassword,
  resetUserAvatar,
  notifyUser,
  getSecuritySettings,
  getUserTrust,
  setUserTrust
} from '@/api/admin'
import { resolveAvatar } from '@/utils/avatar'
import { formatPrice } from '@/utils/price'
import { showConfirm } from '@/utils/dialog'
import toast from '@/utils/toast'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminRowMenu from './AdminRowMenu.vue'
import { useUserStore } from '@/stores/user'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminCheckbox from '@/components/admin/AdminCheckbox.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import IslandIcon from '@/components/island/IslandIcon.vue'

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const search = ref('')
const phoneFilter = ref('all')
const loading = ref(false)
const detail = ref(null)
const defaultResetPwd = ref('Campus@123456')

const formOpen = ref(false)
const editingId = ref(null)
const formSaving = ref(false)
const userForm = reactive({ username: '', email: '', password: '', phone: '', role: 'user', status: 'active' })

const notifyTarget = ref(null)
const notifying = ref(false)
const disposalTarget = ref(null)
const disposalSaving = ref(false)
const disposalForm = reactive({ type: 'ban', duration: '24', customHours: 24, reason: '' })
const notifyForm = reactive({
  category: 'profile_issue',
  severity: 'warning',
  title: '',
  content: '',
  actionUrl: '/profile',
  actionLabel: '前往个人中心处理',
  sendEmail: false
})

const USER_ISSUE_TEMPLATES = [
  {
    label: '昵称违规整改',
    category: 'profile_issue',
    severity: 'warning',
    title: '您的账号昵称不符合校园规范，请及时修改',
    content: '经管理员核查，您的当前昵称存在不当用语或冒用信息。请于 24 小时内前往「个人中心」修改为文明规范的昵称，逾期将采取限制措施。',
    actionUrl: '/profile',
    actionLabel: '前往修改昵称'
  },
  {
    label: '头像违规整改',
    category: 'profile_issue',
    severity: 'warning',
    title: '您的头像不符合社区规范，请及时更换',
    content: '经管理员核查，您的个人头像内容存在违规风险，请尽快前往「个人中心」更换合规头像，感谢配合。',
    actionUrl: '/profile',
    actionLabel: '前往更换头像'
  },
  {
    label: '手机号绑定催办',
    category: 'phone_reminder',
    severity: 'danger',
    title: '请尽快绑定真实手机号，逾期将自动注销账号',
    content: '平台核查到您的账号尚未绑定有效手机号。请在 7 天宽限期内前往「个人中心」填写并保存真实手机号，否则系统将自动注销当前账号。',
    actionUrl: '/profile?menu=profile',
    actionLabel: '立即去绑定'
  },
  {
    label: '一人一号风控警告',
    category: 'account_security',
    severity: 'danger',
    title: '检测到异常重复注册行为（一人一号规范警告）',
    content: '系统检测到您所在设备/网络存在多个关联账号。平台实行「一人一号」诚信机制，请仅保留一个常用账号，恶意批量注册将予以封禁处理。',
    actionUrl: '/profile',
    actionLabel: '查看账号信息'
  }
]

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const userStore = useUserStore()
const currentUserId = ref(null)
const isSuperAdmin = computed(() => userStore.userInfo?.role === 'super_admin')
const hasRowActions = (u) => {
  if (u.id === currentUserId.value) return false
  if (u.role === 'user' || u.role === 'moderator') return true
  return u.role === 'admin' && isSuperAdmin.value
}
const roleLabel = (role) => role === 'super_admin' ? '超级管理员' : role === 'admin' ? '管理员' : role === 'moderator' ? '版主' : '用户'
// 后端注册即分配 preset-1~8，已是预设头像时「重置违规头像」没有任何效果
const isPresetAvatar = (u) => /(^|\/)preset-\d+\.(jpe?g|png|webp)$/i.test(String(u?.avatar || ''))
const roleDot = (role) => (role === 'super_admin' || role === 'admin' ? 'dot--accent' : role === 'moderator' ? 'dot--amber' : 'dot--gray')

const statusLabel = (s) => (s === 'banned' ? '已封禁' : s === 'deactivated' ? '已注销' : '正常')
const statusDot = (s) => (s === 'banned' ? 'dot--red' : s === 'deactivated' ? 'dot--gray' : 'dot--green')

const isFuture = (value) => !!value && new Date(value).getTime() > Date.now()
const hasMute = (u) => isFuture(u?.mute_until)
const hasPublishBan = (u) => isFuture(u?.publish_ban_until)
const activeRestrictionLabels = (u) => {
  const labels = []
  if (u?.status === 'banned') labels.push('封禁中')
  if (isFuture(u?.mute_until)) labels.push('禁言中')
  if (isFuture(u?.publish_ban_until)) labels.push('禁止发布')
  return labels
}
const restrictionText = (until, reason) => {
  if (!until) {
    return reason ? `永久（${reason}）` : '未限制'
  }
  const dateText = formatFull(until)
  const expired = new Date(until).getTime() <= Date.now()
  return `${expired ? '已到期' : '至'} ${dateText}${reason ? `（${reason}）` : ''}`
}

const remainDeadlineText = (dl) => {
  if (!dl) return ''
  const diff = new Date(dl).getTime() - Date.now()
  if (Number.isNaN(diff)) return ''
  if (diff <= 0) return '（已逾期）'
  const hours = Math.ceil(diff / 3600000)
  return hours >= 24 ? `（剩 ${Math.ceil(hours / 24)} 天）` : `（剩 ${hours}h）`
}

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const formatFull = (d) => {
  if (!d) return '-'
  return new Date(d).toLocaleString('zh-CN', { hour12: false })
}

const PRODUCT_STATUS = { available: '在售', reserved: '预留', sold: '已售', removed: '已下架', frozen: '纠纷冻结' }
const ORDER_STATUS = {
  pending: '待确认', confirmed: '已确认', paid: '已付款',
  shipped: '已发货', completed: '已完成', cancelled: '已取消'
}
const productStatusText = (s) => PRODUCT_STATUS[s] || s
const orderStatusText = (s) => ORDER_STATUS[s] || s

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listUsers({
      search: search.value.trim(),
      phone: phoneFilter.value,
      page: p,
      pageSize
    })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('获取用户列表失败:', error)
  } finally {
    loading.value = false
  }
}

/* ---------- 用户增删改 ---------- */
const openForm = (u = null) => {
  editingId.value = u?.id ?? null
  Object.assign(userForm, {
    username: u?.username || '',
    email: u?.email || '',
    phone: u?.phone || '',
    // 版主（moderator）角色已下线：后端不给它任何后台权限，历史遗留数据编辑时按普通用户落库
    role: u?.role === 'admin' ? 'admin' : 'user',
    password: '',
    status: u?.status || 'active'
  })
  formOpen.value = true
}

const submitForm = async () => {
  if (formSaving.value) return
  formSaving.value = true
  try {
    const payload = {
      username: userForm.username.trim(),
      email: userForm.email.trim(),
      phone: userForm.phone.trim(),
      role: userForm.role,
      password: userForm.password
    }
    const res = editingId.value
      ? await updateUser(editingId.value, payload)
      : await createUser(payload)
    toast.success(res?.message || (editingId.value ? '已保存' : '已创建'))
    formOpen.value = false
    if (detail.value?.user?.id === editingId.value) detail.value = null
    await reload(1)
  } catch (error) {
    toast.error(error?.response?.data?.error || '保存失败')
  } finally {
    formSaving.value = false
  }
}

const handleDelete = async (u) => {
  const ok = await showConfirm({
    title: '删除用户账号',
    message: `确定删除用户「${u.username}」（#${u.id}）吗？该用户的商品、订单、消息等关联数据将被一并移除，操作不可恢复且会记入审计日志。`,
    type: 'danger',
    confirmText: '确认删除',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    const res = await deleteUser(u.id)
    toast.success(res?.message || '已删除用户')
    if (detail.value?.user?.id === u.id) detail.value = null
    await reload()
  } catch (error) {
    toast.error(error?.response?.data?.error || '删除用户失败')
  }
}

const openDetail = async (u) => {
  try {
    detail.value = await getUserDetail(u.id)
    userTrust.value = null
    if (detail.value?.user?.role === 'user') {
      try {
        userTrust.value = await getUserTrust(u.id)
        trustForm.to_level = userTrust.value.trust_level
        trustForm.reason = ''
      } catch (e) {
        console.error('获取用户信用失败:', e)
      }
    }
  } catch (error) {
    console.error('获取用户详情失败:', error)
  }
}

const userTrust = ref(null)
const trustSaving = ref(false)
const trustForm = reactive({ to_level: 'normal', reason: '' })

const adjustTrust = async () => {
  if (!detail.value || trustSaving.value) return
  const confirmed = await showConfirm({
    title: '调整信用等级',
    message: `确定将 ${detail.value.user.username} 的信用等级调整为「${{ normal: '信用正常', warned: '信用提醒', restricted: '交易受限', dishonest: '失信公示' }[trustForm.to_level]}」？将通知用户并记录审计。`,
    type: 'warning',
    confirmText: '确认调整',
    cancelText: '取消'
  })
  if (!confirmed) return
  trustSaving.value = true
  try {
    await setUserTrust(detail.value.user.id, { to_level: trustForm.to_level, reason: trustForm.reason.trim() })
    toast.success('信用等级已调整并通知用户')
    trustForm.reason = ''
    userTrust.value = await getUserTrust(detail.value.user.id)
    trustForm.to_level = userTrust.value.trust_level
    await reload()
  } catch (error) {
    toast.error(error.response?.data?.error || '调整信用等级失败')
  } finally {
    trustSaving.value = false
  }
}

const notifyEmailToast = (res, fallbackSuccess) => {
  const msg = res?.message || fallbackSuccess
  if (res?.emailDelivery?.attempted && !res?.emailDelivery?.sent) {
    toast.warning(msg)
  } else {
    toast.success(msg)
  }
}

const handleResetPassword = async (u) => {
  const ok = await showConfirm({
    title: '重置为平台默认密码',
    message: `确定将用户「${u.username}」的登录密码重置为重置后默认密码（${defaultResetPwd.value}）吗？重置后系统会将新密码发送至其注册邮箱（${u.email || '无邮箱'}），并同步写入站内系统消息。`,
    type: 'warning',
    confirmText: '确认重置并发送邮件',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    const res = await resetUserPassword(u.id, { notifyUser: true })
    notifyEmailToast(
      res,
      `已重置「${u.username}」的密码为：${res.defaultPassword || defaultResetPwd.value}`
    )
  } catch (error) {
    toast.error(error?.response?.data?.error || '重置密码失败')
  }
}

const handleResetAvatar = async (u) => {
  const ok = await showConfirm({
    title: '重置违规头像',
    message: `确定将用户「${u.username}」的头像强制重置为系统默认预设头像，并向其发送头像违规系统消息吗？`,
    type: 'danger',
    confirmText: '确认重置',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    const res = await resetUserAvatar(u.id, { reason: '头像内容不符合校园社区规范' })
    toast.success(res.message || '头像已重置并发送通知')
    await reload()
    if (detail.value?.user?.id === u.id) {
      detail.value = await getUserDetail(u.id)
    }
  } catch (error) {
    toast.error(error?.response?.data?.error || '重置头像失败')
  }
}

const openNotifyModal = (u) => {
  notifyTarget.value = u
  notifyForm.sendEmail = u.status !== 'active'
  applyUserIssue(USER_ISSUE_TEMPLATES[0])
}

const applyUserIssue = (tpl) => {
  notifyForm.category = tpl.category
  notifyForm.severity = tpl.severity
  notifyForm.title = tpl.title
  notifyForm.content = tpl.content
  notifyForm.actionUrl = tpl.actionUrl
  notifyForm.actionLabel = tpl.actionLabel
}

const submitUserNotify = async () => {
  if (!notifyTarget.value) return
  notifying.value = true
  try {
    const res = await notifyUser(notifyTarget.value.id, {
      category: notifyForm.category,
      severity: notifyForm.severity,
      title: notifyForm.title.trim(),
      content: notifyForm.content.trim(),
      actionUrl: notifyForm.actionUrl,
      actionLabel: notifyForm.actionLabel,
      sendEmail: Boolean(notifyForm.sendEmail)
    })
    notifyEmailToast(res, `已向「${notifyTarget.value.username}」发送系统消息`)
    notifyTarget.value = null
  } catch (error) {
    toast.error(error?.response?.data?.error || '发送失败')
  } finally {
    notifying.value = false
  }
}

/* 已注销恢复：后端 PATCH /users/:id/status=active，会补发登录邮件、重算手机号宽限期并写操作日志 */
const restoreUser = async (u) => {
  if (!u || !isSuperAdmin.value) return
  const ok = await showConfirm({
    title: `恢复账号 · ${u.username}`,
    message: `将把「${u.username}」从「已注销」恢复为正常账号：可立即登录，未绑定手机号会重新获得宽限期；注销时被一起下架的在售商品会随账号一并重新上架，管理员手动下架或违规隐藏的商品不受影响。确定恢复？`,
    type: 'warning',
    confirmText: '确认恢复',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    const res = await setUserStatus(u.id, 'active', '管理员核实后恢复注销账号', null)
    const restored = Number(res?.restoredProducts || 0)
    notifyEmailToast(
      res,
      restored > 0
        ? `已恢复「${u.username}」的账号，并连带恢复 ${restored} 件在售商品`
        : `已恢复「${u.username}」的账号`
    )
    disposalTarget.value = null
    await refreshAfterDisposal(u.id)
  } catch (error) {
    toast.error(error?.response?.data?.error || '恢复账号失败')
  }
}

const openDisposal = (u) => {
  if (!isSuperAdmin.value) {
    toast.warning('仅超级管理员可以处置用户')
    return
  }
  // 已注销账号走「恢复账号」，处置会把 deactivated 覆盖成 banned 并清掉注销原因
  if (u?.status === 'deactivated') {
    toast.warning('该账号已注销，请先恢复账号再处置')
    return
  }
  disposalTarget.value = u
  disposalForm.type = 'ban'
  disposalForm.duration = '24'
  disposalForm.customHours = 24
  disposalForm.reason = ''
}

const refreshAfterDisposal = async (userId) => {
  await reload()
  if (detail.value?.user?.id === userId) {
    detail.value = await getUserDetail(userId)
  }
}

const submitDisposal = async () => {
  if (!disposalTarget.value || disposalSaving.value) return
  const reason = disposalForm.reason.trim()
  if (reason.length < 4) {
    toast.warning('请填写至少 4 个字的处理原因')
    return
  }
  const hours = disposalForm.duration === 'custom'
    ? Number(disposalForm.customHours)
    : Number(disposalForm.duration)
  if (!Number.isFinite(hours) || hours < 0 || hours > 8760) {
    toast.warning('时长需在 0-8760 小时之间（0 表示永久）')
    return
  }
  const u = disposalTarget.value
  const label = disposalForm.type === 'ban' ? '封号' : disposalForm.type === 'mute' ? '禁言' : '禁止发布'
  const ok = await showConfirm({
    title: `${label} · ${u.username}`,
    message: `将对该账号执行${label}，${hours > 0 ? `${hours} 小时后自动解除` : '永久生效'}，并发送站内信与邮件通知，记录操作日志。确定执行？`,
    type: 'danger',
    confirmText: `确认${label}`,
    cancelText: '取消'
  })
  if (!ok) return
  disposalSaving.value = true
  try {
    let res
    if (disposalForm.type === 'ban') {
      res = await setUserStatus(u.id, 'banned', reason, hours)
    } else {
      res = await setUserRestriction(u.id, {
        type: disposalForm.type === 'mute' ? 'mute' : 'publish',
        durationHours: hours,
        reason
      })
    }
    notifyEmailToast(res, `已对「${u.username}」执行${label}`)
    disposalTarget.value = null
    await refreshAfterDisposal(u.id)
  } catch (error) {
    toast.error(error?.response?.data?.error || `${label}失败`)
  } finally {
    disposalSaving.value = false
  }
}

const liftDisposal = async (type) => {
  const u = disposalTarget.value
  if (!u || disposalSaving.value) return
  const label = type === 'ban' ? '封禁' : type === 'mute' ? '禁言' : '发布限制'
  const ok = await showConfirm({
    title: `解除${label}`,
    message: `确定解除「${u.username}」的${label}？系统会发送解除通知并记录操作日志。`,
    type: 'warning',
    confirmText: '确认解除',
    cancelText: '取消'
  })
  if (!ok) return
  disposalSaving.value = true
  try {
    let res
    if (type === 'ban') {
      res = await setUserStatus(u.id, 'active', '', null)
    } else {
      res = await clearUserRestriction(u.id, type)
    }
    notifyEmailToast(res, `已解除「${u.username}」的${label}`)
    disposalTarget.value = null
    await refreshAfterDisposal(u.id)
  } catch (error) {
    toast.error(error?.response?.data?.error || `解除${label}失败`)
  } finally {
    disposalSaving.value = false
  }
}

const toggleAdmin = async (u) => {
  if (!isSuperAdmin.value) return
  const granting = u.role === 'user'
  const ok = await showConfirm({
    title: granting ? '授予管理员' : '撤销管理员',
    message: granting
      ? `「${u.username}」将获得管理后台全部权限（封禁用户、下架商品等），并发送安全通知邮件。确定授予？`
      : `撤销后「${u.username}」将无法访问管理后台，并发送权限变更通知邮件。确定撤销？`,
    type: granting ? 'warning' : 'danger',
    confirmText: granting ? '授予管理员权限' : '撤销管理员权限',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    const res = await setUserRole(u.id, granting ? 'admin' : 'user')
    notifyEmailToast(res, granting ? '已授予管理员权限' : '已撤销管理员权限')
    await reload()
  } catch (error) {
    toast.error(error?.response?.data?.error || '更新用户角色失败')
  }
}

const onRefresh = () => reload(1)

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  try {
    currentUserId.value = Number(JSON.parse(localStorage.getItem('userInfo') || '{}').id) || null
  } catch {
    currentUserId.value = null
  }
  getSecuritySettings()
    .then((s) => { if (s?.defaultResetPassword) defaultResetPwd.value = s.defaultResetPassword })
    .catch(() => {})
  reload(1)
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.phone-line {
  font-size: 11.5px;
  margin-top: 2px;
}

.phone-warn {
  color: var(--ad-danger);
  font-weight: 600;
}

.risk-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 3px;
}

.risk-pill {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ad-danger-soft);
  color: var(--ad-danger);
  font-size: 11px;
  font-weight: 700;
}

.preset-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.tpl-btn {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--ad-line-strong);
  background: var(--ad-surface-2);
  color: var(--ad-ink);
  font-size: 12px;
  cursor: pointer;
}

.tpl-btn:hover {
  border-color: var(--ad-accent);
  color: var(--ad-accent);
}

.notify-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.f-label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: var(--ad-muted);
}

.ad-input,
.ad-textarea {
  width: 100%;
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px solid var(--ad-line-strong);
  background: var(--ad-surface-2);
  color: var(--ad-ink);
  font-size: 13px;
  font-family: inherit;
}

.full-w {
  width: 100%;
}

.req { color: var(--ad-danger, #b42318); font-style: normal; }
.form-hint {
  margin: 4px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ad-surface-soft, var(--ad-hover));
  color: var(--ad-ink-3, var(--ad-ink-2));
  font-size: 12px;
  line-height: 1.7;
}

.email-fallback-tip {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ad-danger-soft);
  border: 1px solid color-mix(in srgb, var(--ad-danger) 24%, transparent);
  color: var(--ad-danger);
  font-size: 12px;
  line-height: 1.55;
}

.email-opt-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ad-surface-2);
  border: 1px solid var(--ad-line);
}

.check-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ad-ink);
  font-size: 12.5px;
  cursor: pointer;
}

/* 卡片视图默认隐藏，≤640px 换卡片 */
.user-cards {
  display: none;
}

.ucard {
  padding: 14px 16px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-line);
  border-radius: 14px;
  box-shadow: var(--ad-shadow-card);
}

.ucard-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.ucard-id {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ucard-id b {
  font-size: 15px;
  color: var(--ad-ink);
}

.ucard-id .muted {
  font-size: 12px;
}

.ucard-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin: 10px 0;
}

@media (max-width: 640px) {
  .table-wrap {
    display: none;
  }

  .user-cards {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 14px;
  }
}

.trust-adjust {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0;
}
.trust-adjust .btn-primary { align-self: flex-start; }
.trust-reason {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--ad-line);
  border-radius: 9px;
  background: var(--ad-surface);
  color: var(--ad-ink);
  font-size: 12px;
  line-height: 1.6;
  resize: vertical;
}
/* 信用事件独立限高滚动：避免右栏被长列表撑得远大于左栏、破坏双栏整齐度 */
.trust-events {
  margin-top: 8px;
  max-height: 132px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding-right: 4px;
  padding-bottom: 6px;
  /* 底部渐隐提示还有更多事件，避免最后一条看着像被 footer 截断 */
  mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent 100%);
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent 100%);
}
.trust-event { display: flex; flex-direction: column; gap: 2px; align-items: flex-start; }
.trust-event .t { white-space: normal; word-break: break-word; }
</style>

<style scoped>
.restriction-actions {
  margin-top: 12px;
}
.restriction-actions .btn-ghost {
  width: 100%;
}
.text-danger {
  color: var(--ad-danger, #b42318);
}
</style>
