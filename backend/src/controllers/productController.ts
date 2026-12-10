import { Request, Response } from 'express';
import * as ProductModel from '../models/productModel';
import * as DisputeModel from '../models/disputeModel';
import * as CategoryModel from '../models/categoryModel';
import * as TrustModel from '../models/trustModel';
import { UserModel } from '../models/userModel';
import { assertCanPublish } from '../services/userRestrictionService';
import { parsePagination, toPositiveInt, trimmedString } from '../utils/validation';

const CONDITIONS = ['new', 'like-new', 'good', 'fair', 'poor'];
const STATUSES = ['available', 'sold', 'reserved'];

interface ProductInputResult {
  error?: string;
  data?: {
    title?: string;
    description?: string;
    price?: number;
    condition?: string;
    category?: string;
    images?: string[];
    status?: 'available' | 'sold' | 'reserved';
  };
}

const validateProductInput = (body: any, partial = false): ProductInputResult => {
  const data: ProductInputResult['data'] = {};

  if (!partial || body.title !== undefined) {
    const title = trimmedString(body.title);
    if (!title || title.length > 100) return { error: '标题不能为空且不能超过100个字符' };
    data!.title = title;
  }

  if (!partial || body.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description || description.length > 5000) {
      return { error: '描述不能为空且不能超过5000个字符' };
    }
    data!.description = description;
  }

  if (!partial || body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0 || price > 9999999) {
      return { error: '价格需大于 0 且不超过 9,999,999 元，最多两位小数' };
    }
    if (Math.abs(price * 100 - Math.round(price * 100)) > 1e-6) {
      return { error: '价格最多保留两位小数' };
    }
    data!.price = Math.round(price * 100) / 100;
  }

  if (!partial || body.condition !== undefined) {
    const condition = trimmedString(body.condition);
    if (!CONDITIONS.includes(condition)) return { error: '无效的商品成色' };
    data!.condition = condition;
  }

  if (!partial || body.category !== undefined) {
    const category = trimmedString(body.category);
    if (!category || category.length > 50) return { error: '商品分类不合法' };
    data!.category = category;
  }

  if (!partial || body.images !== undefined) {
    if (!Array.isArray(body.images) || body.images.length === 0 || body.images.length > 9) {
      return { error: '商品图片需为1-9张' };
    }
    const images = body.images.map((item: unknown) => trimmedString(item));
    if (images.some((url: string) => !url || url.length > 500)) {
      return { error: '商品图片地址不合法' };
    }
    data!.images = images;
  }

  if (body.status !== undefined) {
    const status = trimmedString(body.status);
    if (!STATUSES.includes(status)) return { error: '无效的商品状态' };
    data!.status = status as 'available' | 'sold' | 'reserved';
  }

  if (partial && Object.keys(data!).length === 0) {
    return { error: '没有需要更新的内容' };
  }

  return { data };
};

export const getProducts = async (req: Request, res: Response): Promise<void> => {
  try {
    const category = req.query.category as string;
    const status = req.query.status !== undefined ? String(req.query.status) : 'available';
    const { limit, offset } = parsePagination(req.query.limit, req.query.offset, 20);
    const search = req.query.search as string;
    const userId = req.query.user_id ? toPositiveInt(req.query.user_id) : null;
    if (req.query.user_id && !userId) {
      res.status(400).json({ success: false, message: '无效的用户ID' });
      return;
    }
    if (!['available', 'sold', 'reserved', 'all'].includes(status)) {
      res.status(400).json({ success: false, message: '无效的商品状态' });
      return;
    }
    if (typeof search === 'string' && search.length > 100) {
      res.status(400).json({ success: false, message: '搜索词过长' });
      return;
    }

    // 首页随机顺序：同一 seed 在分页与分类切换间保持稳定，刷新页面才换新顺序
    const wantsShuffle = String(req.query.shuffle || '') === '1' || String(req.query.shuffle || '') === 'true';
    const rawSeed = typeof req.query.seed === 'string' ? req.query.seed.trim() : '';
    if (wantsShuffle && !/^[A-Za-z0-9_-]{1,32}$/.test(rawSeed)) {
      res.status(400).json({ success: false, message: '随机排序缺少有效 seed' });
      return;
    }

    const products = await ProductModel.getAllProducts(
      category,
      status,
      limit,
      offset,
      search,
      userId ?? undefined,
      wantsShuffle ? rawSeed : undefined
    );
    
    res.json({
      success: true,
      data: products,
      pagination: {
        limit,
        offset,
        hasMore: products.length === limit
      }
    });
  } catch (error) {
    console.error('获取商品列表失败:', error);
    res.status(500).json({
      success: false,
      message: '获取商品列表失败'
    });
  }
};

export const getProductById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, message: '无效的商品ID' });
      return;
    }

    const viewerId = Number((req as any).user?.userId || 0);
    // 先按公开口径查；若未命中且携带登录态，则检查是否为卖家本人或管理员预览未绑手机的私有商品
    let product = await ProductModel.getProductById(id);

    if (!product && viewerId > 0) {
      const candidate = await ProductModel.getProductById(id, { includeUnboundSeller: true, includeHidden: true });
      if (candidate) {
        if (Number(candidate.seller_id) === viewerId) {
          product = candidate;
        } else {
          const viewer = await UserModel.findById(viewerId);
          if (['admin', 'super_admin'].includes(String(viewer?.role))) {
            product = candidate;
          }
        }
      }
    }

    if (!product) {
      res.status(404).json({
        success: false,
        message: '商品不存在'
      });
      return;
    }

    // 纠纷公示（隐私最小化）：仅状态与裁决摘要，不含纠纷内容与对方身份
    (product as any).dispute_notice = await DisputeModel.getProductDisputeNotice(id);
    // 卖家信用公示：仅等级与近180天已裁决纠纷数
    const sellerTrust = await TrustModel.getPublicTrustInfo(Number(product.seller_id));
    (product as any).seller_trust = {
      ...sellerTrust,
      trust_level_label: TrustModel.TRUST_LEVEL_LABELS[sellerTrust.trust_level],
    };

    res.json({
      success: true,
      data: product
    });
  } catch (error) {
    console.error('获取商品详情失败:', error);
    res.status(500).json({
      success: false,
      message: '获取商品详情失败'
    });
  }
};

/**
 * 记录商品浏览：详情页挂载时调用一次（与详情读取分离，避免刷新/收藏等重取详情造成虚增）。
 * 返回自增后的浏览量，供前端即时回显。
 */
export const recordProductView = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, message: '无效的商品ID' });
      return;
    }
    const viewCount = await ProductModel.incrementViewCount(id);
    if (viewCount === null) {
      res.status(404).json({ success: false, message: '商品不存在' });
      return;
    }
    res.json({ success: true, data: { view_count: viewCount } });
  } catch (error) {
    console.error('记录商品浏览失败:', error);
    res.status(500).json({ success: false, message: '记录商品浏览失败' });
  }
};

export const createProduct = async (req: Request, res: Response): Promise<void> => {
  try {
    const validation = validateProductInput(req.body, false);
    if (validation.error) {
      res.status(400).json({ success: false, message: validation.error });
      return;
    }

    // 从认证中间件获取当前用户ID
    const authenticatedReq = req as any;
    const seller_id = authenticatedReq.user?.userId;

    if (!seller_id) {
      res.status(401).json({
        success: false,
        message: '未登录或登录已过期'
      });
      return;
    }

    // 发布限制：超管可临时禁止该用户发布/编辑商品
    const publishBlocked = await assertCanPublish(Number(seller_id));
    if (publishBlocked) {
      res.status(403).json({ success: false, code: 'PUBLISH_BANNED', message: publishBlocked });
      return;
    }

    // 信用门禁：交易受限 / 失信用户暂停发布新商品
    const trustLevel = await TrustModel.getUserTrustLevel(Number(seller_id));
    if (trustLevel === 'restricted' || trustLevel === 'dishonest') {
      res.status(403).json({
        success: false,
        code: 'TRUST_RESTRICTED',
        message: trustLevel === 'dishonest'
          ? '您的账号处于失信公示状态，暂停发布与下单。履行裁决义务经确认后可回升，或在个人中心「信用记录」提交申诉。'
          : '您的账号处于交易受限状态，暂停发布新商品；已有订单可继续履行。履行裁决义务经确认后可回升，或提交申诉。'
      });
      return;
    }

    // 类目以库里为准：停用的类目即使绕过前端也发不上去
    const publishCategory = await CategoryModel.findActiveCategoryByName(validation.data!.category!);
    if (!publishCategory) {
      res.status(400).json({
        success: false,
        message: '该商品分类已停用，请重新选择分类'
      });
      return;
    }

    const productId = await ProductModel.createProduct({
      title: validation.data!.title!,
      description: validation.data!.description!,
      price: validation.data!.price!,
      condition: validation.data!.condition!,
      category: validation.data!.category!,
      images: validation.data!.images!,
      seller_id
    });

    res.status(201).json({
      success: true,
      data: { id: productId },
      message: '商品发布成功'
    });
  } catch (error) {
    console.error('创建商品失败:', error);
    res.status(500).json({
      success: false,
      message: '创建商品失败'
    });
  }
};

export const updateProductStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, message: '无效的商品ID' });
      return;
    }
    const { status } = req.body;
    const sellerId = (req as any).user?.userId;
    
    if (!sellerId) {
      res.status(401).json({
        success: false,
        message: '未登录或登录已过期'
      });
      return;
    }
    
    if (!['available', 'sold', 'reserved'].includes(status)) {
      res.status(400).json({
        success: false,
        message: '无效的状态值'
      });
      return;
    }

    const owned = await ProductModel.getProductOwnedState(id, sellerId);
    if (!owned) {
      res.status(404).json({
        success: false,
        message: '商品不存在或无权操作'
      });
      return;
    }
    // 违规隐藏与平台下架是两个口子：隐藏不动交易态，但卖家同样不能自行改回在售
    if (owned.admin_hidden) {
      res.status(403).json({
        success: false,
        code: 'PRODUCT_HIDDEN',
        message: '商品因违规被平台隐藏，处理结果以系统消息为准'
      });
      return;
    }
    const currentStatus = owned.status;
    // 平台下架 / 纠纷冻结 / 已售出的商品不允许卖家自行恢复上架，避免违规商品复活与一物二卖
    if (currentStatus === 'removed') {
      res.status(403).json({
        success: false,
        message: '商品已被平台下架，如需恢复请联系管理员'
      });
      return;
    }
    if (currentStatus === 'frozen') {
      res.status(409).json({
        success: false,
        message: '商品涉及未结案纠纷，已暂停交易，结案后自动恢复'
      });
      return;
    }
    if (currentStatus === 'sold' && status !== 'sold') {
      res.status(409).json({
        success: false,
        message: '商品已售出，不能重新上架或改回预定'
      });
      return;
    }

    const success = await ProductModel.updateProductStatus(id, status, sellerId, currentStatus);

    if (!success) {
      res.status(409).json({
        success: false,
        message: '商品状态已变化，请刷新后重试'
      });
      return;
    }
    
    res.json({
      success: true,
      message: '状态更新成功'
    });
  } catch (error) {
    console.error('更新商品状态失败:', error);
    res.status(500).json({
      success: false,
      message: '更新商品状态失败'
    });
  }
};

export const deleteProduct = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, message: '无效的商品ID' });
      return;
    }
    const sellerId = (req as any).user?.userId;
    
    if (!sellerId) {
      res.status(401).json({
        success: false,
        message: '未登录或登录已过期'
      });
      return;
    }
    
    // 有订单的商品不能物理删除，否则 orders.product_id 的级联删除会抹掉订单历史
    if (await ProductModel.hasOrdersForProduct(id)) {
      res.status(409).json({
        success: false,
        message: '该商品已产生订单，不能删除。可将其标记为下架或已售。'
      });
      return;
    }
    // 纠纷未结期间禁止删除，保留证据链
    if (await DisputeModel.hasActiveDisputeForProduct(id)) {
      res.status(409).json({
        success: false,
        message: '商品涉及未结案纠纷，结案前不能删除'
      });
      return;
    }

    const success = await ProductModel.deleteProduct(id, sellerId);
    
    if (!success) {
      res.status(404).json({
        success: false,
        message: '商品不存在或无权操作'
      });
      return;
    }
    
    res.json({
      success: true,
      message: '商品删除成功'
    });
  } catch (error) {
    console.error('删除商品失败:', error);
    res.status(500).json({
      success: false,
      message: '删除商品失败'
    });
  }
};

// 编辑商品
export const updateProduct = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, message: '无效的商品ID' });
      return;
    }
    const sellerId = (req as any).user?.userId;

    if (!sellerId) {
      res.status(401).json({
        success: false,
        message: '未登录或登录已过期'
      });
      return;
    }

    const publishBlocked = await assertCanPublish(Number(sellerId));
    if (publishBlocked) {
      res.status(403).json({ success: false, code: 'PUBLISH_BANNED', message: publishBlocked });
      return;
    }

    const validation = validateProductInput(req.body, true);
    if (validation.error) {
      res.status(400).json({ success: false, message: validation.error });
      return;
    }

    // 纠纷未结期间禁止编辑商品信息，防止篡改标题/描述/价格影响裁决
    if (await DisputeModel.hasActiveDisputeForProduct(id)) {
      res.status(409).json({
        success: false,
        message: '商品涉及未结案纠纷，结案前不能编辑商品信息'
      });
      return;
    }

    // 编辑页也能提交状态与类目，必须和状态接口同一套守卫，防止隐藏/下架/已售商品被改回在售
    const owned = await ProductModel.getProductOwnedState(id, sellerId);
    if (!owned) {
      res.status(404).json({ success: false, message: '商品不存在或无权操作' });
      return;
    }
    if (owned.admin_hidden && validation.data!.status !== undefined) {
      res.status(403).json({
        success: false,
        code: 'PRODUCT_HIDDEN',
        message: '商品因违规被平台隐藏，修改内容后可联系管理员复核，暂不能变更交易状态'
      });
      return;
    }
    // 原类目可能已被停用：保持不变可以继续编辑其他字段，改选则必须是启用中的类目
    if (validation.data!.category && validation.data!.category !== owned.category) {
      const targetCategory = await CategoryModel.findActiveCategoryByName(validation.data!.category);
      if (!targetCategory) {
        res.status(400).json({ success: false, message: '该商品分类已停用，请重新选择分类' });
        return;
      }
    }
    const currentStatus = validation.data!.status !== undefined ? owned.status : null;
    if (currentStatus) {
      if (currentStatus === 'removed') {
        res.status(403).json({ success: false, message: '商品已被平台下架，如需恢复请联系管理员' });
        return;
      }
      if (currentStatus === 'sold' && validation.data!.status !== 'sold') {
        res.status(409).json({ success: false, message: '商品已售出，不能重新上架或改回预定' });
        return;
      }
    }

    const success = await ProductModel.updateProduct(id, validation.data!, sellerId, currentStatus || undefined);
    if (!success) {
      res.status(409).json({ success: false, message: '商品状态已变化，请刷新后重试' });
      return;
    }
    res.json({ success: true, message: '商品已更新' });
  } catch (error) {
    console.error('编辑商品失败:', error);
    res.status(500).json({ success: false, message: '编辑商品失败' });
  }
};
// 获取当前用户发布的商品
export const getMyProducts = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).user?.userId;
    const status = req.query.status as string;
    const { limit, offset } = parsePagination(req.query.limit, req.query.offset, 20);
    
    const products = await ProductModel.getUserProducts(userId, status, limit, offset);
    
    res.json({
      success: true,
      data: products,
      pagination: {
        limit,
        offset,
        hasMore: products.length === limit
      }
    });
  } catch (error) {
    console.error('获取我的发布失败:', error);
    res.status(500).json({
      success: false,
      message: '获取我的发布失败'
    });
  }
};
