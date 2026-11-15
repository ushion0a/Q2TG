import Telegram from '../client/Telegram';
import TelegramChat from '../client/TelegramChat';
import { Api } from 'telegram';
import { CustomFile } from 'telegram/client/uploads';
import qrcode from 'qrcode';

export default async function createUserBotByQrCode(owner: TelegramChat, onError: (error: Error) => void) {
  let qrMessage: Api.Message | undefined;
  try {
    return await Telegram.createWithQrCode({
      qrCode: async ({ token, expires }) => {
        await qrMessage?.delete({ revoke: true });
        qrMessage = undefined;
        const url = `tg://login?token=${token.toString('base64url')}`;
        const png = await qrcode.toBuffer(url, { errorCorrectionLevel: 'M', margin: 1, width: 320 });
        const expiresAt = new Date(expires * 1000).toLocaleString('zh-CN', {
          hour12: false,
          timeZone: 'Asia/Shanghai',
        });
        qrMessage = await owner.sendMessage({
          message: `请使用 Telegram 手机客户端扫描二维码登录 UserBot。\n二维码过期时间：${expiresAt}`,
          file: new CustomFile('telegram-userbot-login.png', png.length, '', png),
          linkPreview: false,
        });
      },
      password: async (hint?: string) => {
        const escapedHint = hint?.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const prompt = await owner.sendMessage({
          message: `请输入你的二步验证密码${escapedHint ? '\n密码提示：' + escapedHint : ''}`,
        });
        try {
          const password = await owner.waitForInput();
          try {
            return password.message;
          }
          finally {
            await password.delete({ revoke: true });
          }
        }
        finally {
          await prompt.delete({ revoke: true });
        }
      },
      onError: async error => {
        onError(error);
        return true;
      },
    });
  }
  finally {
    await qrMessage?.delete({ revoke: true });
  }
}
