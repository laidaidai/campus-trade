<template>
  <div class="auth-page">
    <main class="container">
      <h1 class="sr-only">登录或注册校园交易</h1>
      <header class="auth-brand">
        <strong class="brand-name">校园交易</strong>
        <span class="brand-rule" aria-hidden="true"></span>
        <span class="brand-sub">CAMPUS TRADE</span>
      </header>
      <AuthCard />
    </main>
  </div>
</template>

<script setup>
import AuthCard from '@/components/AuthCard.vue'
</script>

<style scoped>
.auth-page {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: var(--bg);
  padding: 34px;
  overflow: hidden;
}

.container {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 960px;
}

.auth-brand {
  display: flex;
  align-items: baseline;
  gap: 14px;
  width: 100%;
  margin: 0 0 20px;
  padding: 0 4px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 14px;
}

.brand-name {
  color: var(--primary-2);
  font-family: var(--font-body);
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.44px;
  line-height: 1;
}

.brand-rule {
  width: 1px;
  height: 15px;
  background: var(--line-strong);
}

.brand-sub {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.12em;
}

@media (max-width: 767px) {
  .auth-page {
    padding: 24px 12px 34px;
    align-items: flex-start;
  }
  .auth-brand { width: 100%; margin-bottom: 16px; padding: 0 8px 12px; }
}

@media (max-width: 480px) {
  .auth-page {
    padding: 18px 10px 26px;
  }
  .container {
    max-width: 100%;
  }
  .auth-brand { padding: 0 6px 10px; }
  .brand-name { font-size: 21px; }
}
</style>
