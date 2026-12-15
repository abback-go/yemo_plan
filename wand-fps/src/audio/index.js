// OWNER: audio (procedural WebAudio synthesis, spatial mix, music). STUB.
export default function createAudio(ctx) {
  return {
    play() {}, listSounds() { return []; },
    async renderOffline() { throw new Error('audio stub: renderOffline not implemented'); },
  };
}
