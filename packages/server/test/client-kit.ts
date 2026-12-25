/** A player over a real connection, for tests. The player itself is the bot in packages/bot. */
import { Bot, type Of } from '../../bot/src/bot';

export type { Of };
export type Client = Bot;
export const Client = {
  async join(port: number, name: string, world?: string, session?: string) {
    const client = await Bot.connect(port, { name, world, session });
    // A test with no session of its own gets one anyway; the server treats each as a new tab.
    return { client, welcome: await client.next('welcome') };
  },
};
