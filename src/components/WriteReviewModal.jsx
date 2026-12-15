import React, { useState, useEffect } from 'react';
import { X, Star, Loader2, CheckCircle2 } from 'lucide-react';
import { reviewService } from '../services/reviewService';
import { formatImageUrl } from '../utils/imageUtils';

const RATING_LABELS = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

export default function WriteReviewModal({
  isOpen,
  onClose,
  product,
  onSubmitted,
}) {
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setRating(5);
      setHoverRating(0);
      setTitle('');
      setComment('');
      setError('');
    }
  }, [isOpen, product?.productId]);

  if (!isOpen || !product) return null;

  const activeStar = hoverRating || rating;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanComment = comment.trim();
    if (cleanComment.length < 3) {
      setError('Please write a few words about your experience.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await reviewService.createReview({
        productId: product.productId,
        rating,
        title: title.trim() || undefined,
        comment: cleanComment,
      });
      const created = res?.data || res;
      if (typeof onSubmitted === 'function') {
        onSubmitted(created);
      }
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Could not submit your review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose?.();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
    >
      <div className="bg-white rounded-3xl w-full max-w-md border border-pink-100 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-pink-100 bg-gradient-to-r from-[#FFF0F5] to-white">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#D81B60]" />
            <h3 className="font-heading font-extrabold text-sm text-gray-900">
              Rate & Review Your Purchase
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-pink-50 rounded-full cursor-pointer transition-colors"
            aria-label="Close review modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Product Preview */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-2xl border border-gray-100">
            <img
              src={formatImageUrl(product.image)}
              alt={product.name}
              className="w-12 h-14 object-cover rounded-xl border border-gray-200 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-bold text-xs text-gray-900 line-clamp-2">{product.name}</p>
              <span className="inline-block mt-1 text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                Verified Delivered Purchase
              </span>
            </div>
          </div>

          {/* Star Selector */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-gray-600">
              Overall Rating
            </label>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(star)}
                    className="p-1 rounded-lg hover:scale-110 transition-transform cursor-pointer"
                    aria-label={`${star} Star`}
                  >
                    <Star
                      className={`w-6 h-6 transition-colors ${
                        star <= activeStar
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-gray-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <span className="text-xs font-extrabold text-[#D81B60]">
                {RATING_LABELS[activeStar]} ({activeStar}/5)
              </span>
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-gray-600">
              Headline (Optional)
            </label>
            <input
              type="text"
              maxLength={100}
              placeholder="e.g. Beautiful festive outfit & soft fabric!"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-pink-300 font-medium"
            />
          </div>

          {/* Comment */}
          <div className="space-y-1">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-gray-600">
              Your Review *
            </label>
            <textarea
              rows={4}
              maxLength={1500}
              required
              placeholder="Share how the size fit, fabric comfort, and quality..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-pink-300 font-medium resize-none"
            />
          </div>

          {error && (
            <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-[#D81B60] hover:bg-[#C2185B] disabled:bg-gray-400 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <span>Submit Review</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
