/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
import type {InstanceParagraphNode} from './paragraph';
import type {
  BaseSelection,
  DOMConversionMap,
  DOMConversionOutput,
  DOMExportOutput,
  LexicalNode,
  LexicalUpdateJSON,
  NodeKey,
} from 'lexical';

import {
  $applyNodeReplacement,
  $isElementNode,
  $isRootNode,
  $isTextNode,
  EditorConfig,
  ElementFormatType,
  ElementNode,
  isHTMLElement,
  LexicalEditor,
  RangeSelection,
  SerializedElementNode,
  setNodeIndentFromDOM,
  Spread,
} from 'lexical';

import {$createBarDecoratorNode, $isBarDecoratorNode} from './bar';
import Styles from './base.module.less';
import {
  DELETE_INSTANCE_NODE,
  InstanceParagraphType,
  numberNodeKey,
} from './const';
import {$createNumberDecoratorNode, $isNumberDecoratorNode} from './number';
import {
  $createInstanceParagraphNode,
  $isEmptyParagraphNode,
  $isInstanceParagraphNode,
} from './paragraph';
import {Instance, InstanceBaseInfo} from './types';
import {
  getCachedClassNameArray,
  getInstanceBaseInfo,
  setDisable,
} from './utils';

/** TODO 数据类型 */
export type SerializedInstanceNode = Spread<
  {
    textFormat: number;
    textStyle: string;
    instance?: InstanceBaseInfo;
  },
  SerializedElementNode
>;

/** @noInheritDoc */

export class InstanceNode extends ElementNode {
  // 标记初始段落数量
  static DEFAULT_PARAGRAPHS = 3;
  __INS = true;
  __instance: {
    value: Instance;
  };
  constructor(
    instanceAddress?: Instance | {value: Instance},
    config: {isTitleOnly?: boolean; isEmpty?: boolean} = {},
    key?: NodeKey,
  ) {
    super(key);
    if (isFixedAddress(instanceAddress)) {
      this.__instance = instanceAddress;
    } else {
      this.__instance = {
        value: instanceAddress || {objectApicode: ''},
      };
    }
    const instance = this.__instance.value;
    if (instance && instance.number) {
      numberNodeKey.set(instance.number, this.getKey());
    }
    // 初始化时自动添加 3 个空段落
    if (!key && this.isEmpty() && config.isEmpty !== true) {
      this.append(
        $createBarDecoratorNode(),
        $createNumberDecoratorNode(),
        ...Array(config.isTitleOnly ? 1 : InstanceNode.DEFAULT_PARAGRAPHS)
          .fill(null)
          .map((_i) => $createInstanceParagraphNode()),
      );
    }
  }

  static getType(): string {
    return 'Instance';
  }

  static clone(node: InstanceNode): InstanceNode {
    return new InstanceNode(node.__instance, {}, node.__key);
  }

  static canBeEmpty() {
    return false;
  }

  static importDOM(): DOMConversionMap | null {
    return {
      p: (node: Node) => ({
        conversion: $convertInstanceElement,
        priority: 0,
      }),
    };
  }

  static importJSON(serializedNode: SerializedInstanceNode): InstanceNode {
    return $createEmptyInstanceNode().updateFromJSON(serializedNode);
  }

  exportDOM(editor: LexicalEditor): DOMExportOutput {
    const {element} = super.exportDOM(editor);

    if (isHTMLElement(element)) {
      if (this.isEmpty()) {
        element.append(document.createElement('br'));
      }

      const formatType = this.getFormatType();
      element.style.textAlign = formatType;
    }

    return {
      element,
    };
  }

  exportJSON(): SerializedInstanceNode {
    return {
      ...super.exportJSON(),
      instance: getInstanceBaseInfo(this.__instance.value),
      // These are included explicitly for backwards compatibility
      textFormat: this.getTextFormat(),
      textStyle: this.getTextStyle(),
    };
  }

  updateFromJSON(
    serializedNode: LexicalUpdateJSON<SerializedInstanceNode>,
  ): this {
    super.updateFromJSON(serializedNode);
    this.__instance.value = serializedNode.instance as unknown as Instance;
    return this;
  }

  // View

  createDOM(config: EditorConfig): HTMLElement {
    const dom = document.createElement('div');
    const classNames = [
      Styles.instance,
      'rich-text-instance',
      getCachedClassNameArray(config.theme, 'instance') ?? [],
    ];
    if (classNames !== undefined) {
      const domClassList = dom.classList;
      domClassList.add(...classNames.flat(1));
    }
    dom.style.position = 'relative';
    dom.setAttribute('instance', 'true');
    dom.setAttribute('key', this.getKey());

    return dom;
  }

  updateDOM(
    prevNode: InstanceNode,
    dom: HTMLElement,
    config: EditorConfig,
  ): boolean {
    return false;
  }

  // Mutation
  insertNewAfter(
    rangeSelection: RangeSelection,
    restoreSelection: boolean,
  ): InstanceNode {
    const newElement = $createInstanceNode();
    newElement.setTextFormat(rangeSelection.format);
    newElement.setTextStyle(rangeSelection.style);
    const direction = this.getDirection();
    newElement.setDirection(direction);
    newElement.setFormat(this.getFormatType());
    newElement.setStyle(this.getStyle());
    this.insertAfter(newElement, restoreSelection);
    return newElement;
  }

  getTextContent(): string {
    const children = this.getPracticalChildren();
    return children
      .map((node) => {
        return node.getTextContent().trim();
      })
      .join('');
  }

  /** 获取实例文档内容的子节点 */
  getPracticalChildren<T extends LexicalNode>(): Array<T> {
    return super
      .getChildren<T>()
      .filter(
        (node) =>
          !$isBarDecoratorNode(node) &&
          !$isNumberDecoratorNode(node) &&
          /** 全选后再输入文字时，会直接插入文本节点到Instance节点 */ !$isTextNode(
            node,
          ),
      );
  }

  /** 获取实例 非实例类型 子节点 */
  getSelfContentChildren<T extends LexicalNode>(): Array<T> {
    return this.getChildren<T>().filter((node) => !$isInstanceNode(node));
  }

  /** 获取实例 实例类型 子节点 */
  getSelfInstanceChildren<T extends InstanceNode>(): Array<T> {
    return this.getPracticalChildren<T>().filter((node) =>
      $isInstanceNode(node),
    );
  }
  getSerialNumber(): string {
    const children =
      this.getParent()
        ?.getChildren()
        .filter((node) => $isInstanceNode(node)) || [];
    if (children.length) {
      const index = String(children.findIndex((node) => node === this)! + 1);
      const ancestor = this.getParent();
      if ($isInstanceNode(ancestor)) {
        const prefix = ancestor.getSerialNumber();
        return `${prefix}${prefix ? '.' : ''}${index}`;
      } else {
        return '';
      }
    }
    return '';
  }

  contentEditable(editor: LexicalEditor) {
    const content = this.getSelfContentChildren();
    content.forEach((node) => {
      if ($isElementNode(node)) {
        const element = editor.getElementByKey(node.getKey());
        if (element) {
          setDisable(node, element);
        }
      }
    });
  }

  collapseAtStart(): boolean {
    const children = this.getPracticalChildren<InstanceParagraphNode>();
    // If we have an empty (trimmed) first paragraph and try and remove it,
    // delete the paragraph as long as we have another sibling to go to
    if (children.every((child) => $isEmptyParagraphNode(child))) {
      const nextSibling = this.getNextSibling();
      const prevSibling = this.getPreviousSibling();
      const result =
        /** 下一个是否存在 */ this.handleRemove(nextSibling) ||
        /** 上一个是否存在 */ this.handleRemove(prevSibling, false);
      return result;
    }
    return false;
  }
  handleRemove(sibling: LexicalNode | null, isNext = true) {
    if (sibling !== null) {
      sibling.selectEnd();
      if ($isInstanceNode(sibling)) {
        const children = sibling.getChildren();
        let anchor = children[0];
        if (!isNext) {
          anchor = children[children.length - 1];
        }
        anchor.selectEnd();
      }
      this.remove();
      return true;
    }
    return false;
  }

  remove(preserveEmptyParent?: boolean): void {
    super.remove(preserveEmptyParent);
    globalThis.dispatchEvent(
      new CustomEvent(DELETE_INSTANCE_NODE, {detail: this}),
    );
  }

  select(_anchorOffset?: number, _focusOffset?: number): RangeSelection {
    const firstChild = this.getChildAtIndex(InstanceParagraphType.Title);
    if (firstChild) {
      return firstChild.selectEnd();
    }
    return super.select(_anchorOffset, _focusOffset);
  }

  static transform(): (node: LexicalNode) => void {
    return (node) => {
      if ($isInstanceNode(node)) {
        node.optimizationParagraph();
      }
    };
  }

  // Keep room for the three toolbar icons without counting nested instances.
  optimizationParagraph() {
    let remaining = InstanceNode.DEFAULT_PARAGRAPHS;
    let child = this.getFirstChild();
    while (child && !$isInstanceNode(child)) {
      if (
        !$isBarDecoratorNode(child) &&
        !$isNumberDecoratorNode(child) &&
        !$isTextNode(child)
      ) {
        remaining--;
        if (remaining === 0) {
          return;
        }
      }
      child = child.getNextSibling();
    }
    for (let i = 0; i < remaining; i++) {
      const paragraph = $createInstanceParagraphNode();
      if (child) {
        child.insertBefore(paragraph);
      } else {
        this.append(paragraph);
      }
    }
  }

  setInstance(instance: Partial<Instance>) {
    // const writable = this.getWritable();
    Object.assign(this.__instance.value, instance);
  }

  isShadowRoot() {
    return true;
  }

  isSelected(selection?: null | BaseSelection): boolean {
    return false;
  }

  isKeyboardSelectable(): boolean {
    return false;
  }
}

function $convertInstanceElement(element: HTMLElement): DOMConversionOutput {
  const node = $createInstanceNode();
  if (element.style) {
    node.setFormat(element.style.textAlign as ElementFormatType);
    setNodeIndentFromDOM(element, node);
  }
  return {node};
}

export function $createInstanceNode(instance?: Instance): InstanceNode {
  return $applyNodeReplacement(new InstanceNode(instance));
}

export function $createTitleOnlyInstanceNode(
  instance?: Instance,
): InstanceNode {
  return $applyNodeReplacement(new InstanceNode(instance, {isTitleOnly: true}));
}

export function $createEmptyInstanceNode(instance?: Instance): InstanceNode {
  return $applyNodeReplacement(new InstanceNode(instance, {isEmpty: true}));
}
export function $isInstanceNode(
  node: LexicalNode | null | undefined,
): node is InstanceNode {
  return node instanceof InstanceNode;
}

/**
 * 保留的原始版本：带段落数量判断、空段落检查和光标调整。
 * 用于后续按需回滚替换当前 `$remove`。
 */
export function $removeLegacy(node: LexicalNode) {
  const parent = node.getParent();
  if ($isInstanceNode(parent)) {
    const practicals = parent.getPracticalChildren();
    const removedSize = practicals.length - 1;
    if (
      removedSize < InstanceNode.DEFAULT_PARAGRAPHS ||
      $isInstanceNode(practicals[InstanceNode.DEFAULT_PARAGRAPHS])
    ) {
      if (
        practicals.findIndex(
          (practical) => practical.getKey() === node.getKey(),
        ) > InstanceNode.DEFAULT_PARAGRAPHS
      ) {
        return true;
      } else if ($isInstanceParagraphNode(node.getPreviousSibling())) {
        node.selectPrevious();
      } else {
        const allEmpty = $checkAllParagraphsEmpty(parent);
        if (allEmpty) {
          const isRemove = parent.collapseAtStart();
          if (!isRemove) {
            node.selectEnd();
          }
        } else {
          node.selectEnd();
        }
      }
      return false;
    }
  }
  return true;
}

export function $remove(node: LexicalNode) {
  const parent = node.getParent();
  if ($isInstanceNode(parent)) {
    // 删除 title 时,不删 title,而是删整个 Instance (连同 title 一起)
    if ($isInstanceParagraphNode(node) && node.isTitle) {
      // 根 Instance 不能让 title 反向触发整段删除 (被设计为永远不被用户级联删除)
      if ($isRootNode(parent.getParent())) {
        return false;
      }
      parent.remove();
      return false;
    }
  }
  return true;
}

/** 删除某个节点时 需要检测是否需要固定段落 */
export function $removedFixedParagraph(
  node: ElementNode,
  remove: () => void,
  isKeepPgh: boolean = false,
) {
  if ($remove(node)) {
    if (isKeepPgh) {
      $keepParagraph(node, remove);
    } else {
      remove();
    }
  } else {
    $replaceWithParagraph(node);
  }
}

/** 删除某个节点时 保留当前段落 */
export function $keepParagraph(node: ElementNode, remove: () => void) {
  const parent = node.getParent();
  if ($isInstanceNode(parent)) {
    $replaceWithParagraph(node).selectEnd();
  } else {
    remove();
  }
}

/** 替换为段落 */
function $replaceWithParagraph(node: ElementNode) {
  const newElement = $createInstanceParagraphNode();
  const children = node.getChildren();
  children.forEach((child) => newElement.append(child));
  node.replace(newElement);
  return newElement;
}

/** 检查所有段落是否为空 */
export function $checkAllParagraphsEmpty(parent: InstanceNode) {
  return parent.getPracticalChildren().every((paragraph) => {
    return paragraph.getTextContent().trim() === '';
  });
}

function isFixedAddress(
  instance?: Instance | {value: Instance},
): instance is {value: Instance} {
  return (
    !!instance &&
    Object.keys(instance).length === 1 &&
    typeof instance.value === 'object'
  );
}

export class InstanceContentNode extends ElementNode {
  static getType(): string {
    return 'Content';
  }

  static clone(node: InstanceContentNode): InstanceContentNode {
    return new InstanceContentNode(node.__key);
  }

  static importJSON(
    serializedNode: SerializedElementNode,
  ): InstanceContentNode {
    return new InstanceContentNode().updateFromJSON(serializedNode);
  }

  exportJSON(): SerializedElementNode {
    return {
      ...super.exportJSON(),
    };
  }

  createDOM(config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    element.setAttribute('content', 'true');
    element.setAttribute('key', this.getKey());
    setDisable(this, element);
    return element;
  }

  updateDOM(
    prevNode: InstanceContentNode,
    dom: HTMLElement,
    config: EditorConfig,
  ): boolean {
    return false;
  }
}

export function $createInstanceContentNode(): InstanceContentNode {
  return $applyNodeReplacement(new InstanceContentNode());
}

export function $isInstanceContentNode(
  node: LexicalNode | null | undefined,
): node is InstanceNode {
  return node instanceof InstanceNode;
}
