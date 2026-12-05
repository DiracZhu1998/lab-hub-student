# Lab Hub — student portal Worker

A tiny Cloudflare Worker that gives your students a page to file weekly reports
and see their own to-dos. They do not need an account: each student gets a private
link, which you can revoke at any time.

It is optional. Lab Hub works perfectly well without it — you just lose the student-facing side.

## Deploy it to your own Cloudflare account

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/DiracZhu1998/lab-hub/tree/main/src/cloud)

Clicking the button asks you to sign in to Cloudflare and to GitHub, then copies
this folder into a repository on your own GitHub account, **creates the KV storage
namespace for you**, and deploys. The free plan is enough.

You will be asked for one secret, **`PI_KEY`**. Generate a long random value:

```bash
openssl rand -hex 32
```

Keep it somewhere safe — you need the same value in the next step.

> If the setup page does not ask you for `PI_KEY`, deploy anyway, then add it by
> hand: Cloudflare dashboard → **Workers & Pages** → your Worker → **Settings** →
> **Variables and Secrets** → **Add** → type **Secret** → name `PI_KEY` → paste the
> value → **Deploy**. It must be a *Secret*, not a *Text* variable.

## Then connect the app

1. Cloudflare shows you the Worker's address, something like
   `https://lab-hub-student.your-account.workers.dev`.
2. In Lab Hub, go to **Settings → Cloud sync**, paste that address, and paste the
   same `PI_KEY`.
3. Sync once. Then, on a member's page, generate their student link and send it to them.

Your `PI_KEY` is stored in your own browser only. It is deliberately never written
into the data file or into backups, so copying your data file to another machine
means entering the key again there.

## What is synced, and what is not

| Synced | Not synced |
|---|---|
| Student names and their link tokens | One-to-one notes |
| Students' to-dos | Annual reviews |
| Students' weekly reports | Grants, orders, stock, bookings |
| Handbook text and the public part of the library | Everything else in your data file |

The Worker never receives your full data file.

## Status

The Worker's API has been exercised against a local mock, and this configuration is
checked with `wrangler deploy --dry-run`. The button itself has **not** been run
end to end on a second person's Cloudflare account. If you try it, please open an
issue and say what happened.

## Deploying by hand instead

```bash
npx wrangler kv namespace create LAB     # put the printed id into wrangler.toml
npx wrangler secret put PI_KEY
npx wrangler deploy
```

## Rebuilding the Worker

`worker.js` is generated — it is `worker.src.js` with `student.html` inlined into it.
After changing either source file:

```bash
node build.js
```

---

# 中文说明

一个很小的 Cloudflare Worker，给学生一个交周报、看自己待办的页面。学生不用注册账号，
每人拿到一条私有链接，你随时可以吊销。

这是可选的。不装它「课题组管理」照样能用，只是少了学生那一端。

## 部署到你自己的 Cloudflare 账号

点上面那个 **Deploy to Cloudflare** 按钮。它会让你登录 Cloudflare 和 GitHub，然后把
这个文件夹复制成你自己 GitHub 账号下的一个仓库，**自动帮你建好 KV 存储空间**，再部署。
免费套餐就够用。

过程中会让你填一个密钥 **`PI_KEY`**。用下面的命令生成一长串随机值，记下来，下一步还要用：

```bash
openssl rand -hex 32
```

> 如果设置页面没有问你要 `PI_KEY`，先部署完，再手动加：Cloudflare 控制台 →
> **Workers & Pages** → 你的 Worker → **Settings** → **Variables and Secrets** →
> **Add** → 类型选 **Secret** → 名字填 `PI_KEY` → 粘贴值 → **Deploy**。
> 必须选 **Secret**，不能选 Text。

## 然后连上应用

1. Cloudflare 会给你 Worker 的网址，形如
   `https://lab-hub-student.你的账号.workers.dev`。
2. 在应用里进「**设置 → 云端同步**」，把网址粘进去，再把同一个 `PI_KEY` 粘进去。
3. 同步一次。然后到某个成员的页面上生成他的学生链接，发给他。

你的 `PI_KEY` 只存在你自己的浏览器里。它**不会**被写进数据文件，也不会进备份——
所以把数据文件拷到另一台电脑上时，需要在那边重新输入一次密钥。

## 同步什么，不同步什么

| 会同步 | 不会同步 |
|---|---|
| 学生姓名和他们的链接令牌 | 一对一谈话记录 |
| 学生的待办 | 年度回顾 |
| 学生的周报 | 经费、采购、库存、预约 |
| 手册正文和资料库里设为公开的部分 | 数据文件里的其他一切 |

Worker 永远拿不到你完整的数据文件。

## 状态说明

Worker 的 API 在本地模拟环境下测过，这份配置也用 `wrangler deploy --dry-run` 校验过。
但按钮本身**没有**在第二个人的 Cloudflare 账号上完整跑过。你要是试了，欢迎提 issue
告诉我结果。

## 手动部署

```bash
npx wrangler kv namespace create LAB     # 把打印出来的 id 填进 wrangler.toml
npx wrangler secret put PI_KEY
npx wrangler deploy
```

## 重新构建 Worker

`worker.js` 是生成的——它是 `worker.src.js` 把 `student.html` 内联进去的结果。
改了其中任何一个源文件之后：

```bash
node build.js
```
