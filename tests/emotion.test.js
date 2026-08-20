import { describe, it, expect } from 'vitest';
import { detectEmotion, EMOTIONS, EMOTION_BY_ID } from '../src/emotion.js';

describe('情绪识别', () => {
  it('识别 8 类情绪的典型例句', () => {
    expect(detectEmotion('气死我了，这也太离谱了吧')).toBe('anger');
    expect(detectEmotion('今天加班到凌晨，好累啊')).toBe('tired');
    expect(detectEmotion('明天就要面试了，压力好大')).toBe('anxious');
    expect(detectEmotion('被误解了，真的好委屈想哭')).toBe('sad');
    expect(detectEmotion('烦死了，旁边一直有人在吵')).toBe('annoyed');
    expect(detectEmotion('一个人吃饭，好孤单')).toBe('lonely');
    expect(detectEmotion('算了，没办法，只能认命')).toBe('helpless');
    expect(detectEmotion('今天天气不错')).toBe('other');
  });

  it('未命中或空文本归为其他', () => {
    expect(detectEmotion('')).toBe('other');
    expect(detectEmotion('   ')).toBe('other');
    expect(detectEmotion('abc123')).toBe('other');
    expect(detectEmotion(null)).toBe('other');
    expect(detectEmotion(undefined)).toBe('other');
  });

  it('多种情绪同时出现时取命中词数最多者', () => {
    expect(detectEmotion('又累又烦，烦死了')).toBe('annoyed');
  });

  it('同分时取更早出现的情绪（确定性）', () => {
    expect(detectEmotion('累死我了，烦死我了')).toBe('tired');
    expect(detectEmotion('烦死我了，累死我了')).toBe('annoyed');
  });

  it('程度副词句式（太X了/真X/好X）也能识别', () => {
    expect(detectEmotion('太烦了，室友半夜还在打游戏')).toBe('annoyed');
    expect(detectEmotion('今天真的太累了')).toBe('tired');
    expect(detectEmotion('真气人，快递又丢了')).toBe('anger');
    expect(detectEmotion('太担心明天的面试了')).toBe('anxious');
    expect(detectEmotion('太委屈了，明明不是我的错')).toBe('sad');
  });

  it('色卡完整：8 类情绪、标签与颜色齐全且唯一', () => {
    expect(EMOTIONS).toHaveLength(8);
    const ids = new Set(EMOTIONS.map((e) => e.id));
    expect(ids.size).toBe(8);
    for (const e of EMOTIONS) {
      expect(e.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(EMOTION_BY_ID[e.id]).toBe(e);
    }
  });
});
