export type ActionType =
  | 'click'
  | 'double_click'
  | 'type'
  | 'navigate'
  | 'scroll'
  | 'wait'
  | 'press_key'
  | 'hover'
  | 'select'
  | 'upload_file'
  | 'expect_download'
  | 'handle_dialog'
  | 'drag_and_drop'
  | 'switch_tab'
  | 'iframe_action'
  | 'finish';

export interface BaseAction {
  type: ActionType;
  description?: string;
}

export interface ClickAction extends BaseAction {
  type: 'click';
  selector: string;
}

export interface DoubleClickAction extends BaseAction {
  type: 'double_click';
  selector: string;
}

export interface TypeAction extends BaseAction {
  type: 'type';
  selector: string;
  text: string;
  clearFirst?: boolean;
}

export interface NavigateAction extends BaseAction {
  type: 'navigate';
  url: string;
}

export interface ScrollAction extends BaseAction {
  type: 'scroll';
  direction: 'up' | 'down';
  amount?: number;
}

export interface WaitAction extends BaseAction {
  type: 'wait';
  ms: number;
}

export interface PressKeyAction extends BaseAction {
  type: 'press_key';
  key: string;
  selector?: string;
}

export interface HoverAction extends BaseAction {
  type: 'hover';
  selector: string;
}

export interface SelectAction extends BaseAction {
  type: 'select';
  selector: string;
  value: string;
}

export interface UploadFileAction extends BaseAction {
  type: 'upload_file';
  selector: string;
  filePath: string;
}

export interface ExpectDownloadAction extends BaseAction {
  type: 'expect_download';
  triggerSelector: string;
  expectedFilenameContains?: string;
}

export interface HandleDialogAction extends BaseAction {
  type: 'handle_dialog';
  response: 'accept' | 'dismiss';
  promptText?: string;
}

export interface DragAndDropAction extends BaseAction {
  type: 'drag_and_drop';
  sourceSelector: string;
  targetSelector: string;
}

export interface SwitchTabAction extends BaseAction {
  type: 'switch_tab';
  tabIndex?: number;
  urlContains?: string;
}

export interface IframeAction extends BaseAction {
  type: 'iframe_action';
  frameSelector: string;
  innerAction: 'click' | 'type';
  selector: string;
  text?: string;
}

export interface FinishAction extends BaseAction {
  type: 'finish';
  reason: string;
}

export type AgentAction =
  | ClickAction
  | DoubleClickAction
  | TypeAction
  | NavigateAction
  | ScrollAction
  | WaitAction
  | PressKeyAction
  | HoverAction
  | SelectAction
  | UploadFileAction
  | ExpectDownloadAction
  | HandleDialogAction
  | DragAndDropAction
  | SwitchTabAction
  | IframeAction
  | FinishAction;

export interface DecisionResult {
  thought: string;
  action: AgentAction;
  actions?: AgentAction[];
  confidence?: number;
}
