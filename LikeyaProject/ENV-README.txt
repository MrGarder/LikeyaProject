Переменные окружения для Render (Environment):

MONGO_URI            — ссылка на MongoDB Atlas (обязательно)
JWT_SECRET           — любая длинная случайная строка (обязательно)
ADMIN_EMAIL          — почта владельца: этот аккаунт становится администратором (обязательно)
PAY_INFO             — реквизиты для пополнения, например: "Элсом: +996 XXX XXX XXX\nMBank: XXXX XXXX XXXX XXXX"
AD_CONTACT           — контакты для рекламодателей, например: "WhatsApp +996 XXX XXX XXX"
PLATFORM_FEE_PERCENT — комиссия сайта с каждого доната в процентах (0 — без комиссии, можно не задавать)

--- Вход через Google и VK (необязательно; кнопки появятся сами, когда переменные заданы) ---
BASE_URL             — адрес сайта без слэша в конце, например: https://likeya.onrender.com
GOOGLE_CLIENT_ID     — Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application)
GOOGLE_CLIENT_SECRET — секрет этого клиента
                       Authorized redirect URI: <BASE_URL>/auth/google/callback
VK_CLIENT_ID         — id.vk.com → «Подключить авторизацию» → создайте приложение (платформа Web)
                       Доверенный Redirect URL: <BASE_URL>/auth/vk/callback

Важно: после обновления все пользователи один раз войдут заново (старые токены без «устройства» больше не действуют).
