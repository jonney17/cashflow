
import { Injectable } from '@angular/core';
import { GoogleGenAI, Type, SchemaType } from "@google/genai";

@Injectable({
  providedIn: 'root'
})
export class GeminiService {
  private ai: GoogleGenAI;
  private modelId = 'gemini-2.5-flash';

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: process.env['API_KEY'] || '' });
  }

  async parseTransaction(input: string): Promise<any> {
    if (!input.trim()) return null;

    const schema = {
      type: Type.OBJECT,
      properties: {
        action: { 
            type: Type.STRING, 
            enum: ["create", "update_status"],
            description: "Default is 'create'. Only use 'update_status' if the user explicitly mentions paying for a specific invoice code (e.g., 'trả đơn 123456', 'khách trả nợ đơn 999')."
        },
        targetCode: {
            type: Type.STRING,
            description: "The 6-digit invoice code if action is 'update_status'. e.g., '829102'.",
            nullable: true
        },
        amount: { type: Type.NUMBER, description: "The monetary value in VND." },
        type: { type: Type.STRING, enum: ["income", "expense"] },
        category: { 
          type: Type.STRING, 
          enum: ["Bán hàng", "Nhập hàng", "Tiền nhà", "Điện nước", "Lương", "Marketing", "Khác"],
        },
        paymentMethod: {
            type: Type.STRING,
            enum: ["cash", "transfer", "cod", "debt", "n/a"],
            description: "For 'create': 'cash' (tiền mặt), 'transfer' (chuyển khoản), 'cod' (ship cod), 'debt' (nợ). For 'update_status': the NEW method (e.g., 'cash' if customer paid cash, 'transfer' if bank)."
        },
        description: { type: Type.STRING }
      },
      required: ["amount", "type", "category", "description", "action", "paymentMethod"],
      propertyOrdering: ["action", "targetCode", "type", "category", "amount", "paymentMethod", "description"]
    };

    try {
      const response = await this.ai.models.generateContent({
        model: this.modelId,
        contents: `Parse transaction: "${input}". 
                   Context: Mom & Baby shop Vietnam.
                   Rules:
                   1. IF input mentions "trả tiền đơn xxx", "hoàn thành đơn xxx", "thanh toán đơn xxx" (where xxx is a number):
                      -> action: 'update_status'
                      -> targetCode: 'xxx'
                      -> paymentMethod: detect if cash or transfer.
                      -> description: "Thanh toán cho đơn xxx"
                      -> amount: 0 (or the amount mentioned, but usually ignored for status update logic)
                   
                   2. ELSE (New transaction):
                      -> action: 'create'
                      -> keywords "ck", "bank" -> paymentMethod: 'transfer'
                      -> keywords "nợ", "thiếu" -> paymentMethod: 'debt'
                      -> keywords "cod", "ship" -> paymentMethod: 'cod'
                   
                   Example 1: "Khách ck trả tiền đơn 839201" -> action:update_status, targetCode:839201, paymentMethod:transfer
                   Example 2: "Bán máy hút sữa 1tr" -> action:create, amount:1000000, paymentMethod:cash`,
        config: {
          responseMimeType: "application/json",
          responseSchema: schema,
          temperature: 0.1
        }
      });

      const text = response.text;
      if (text) {
        return JSON.parse(text);
      }
    } catch (e) {
      console.error("Gemini parse error", e);
      throw e;
    }
    return null;
  }

  async getFinancialAdvice(summary: string): Promise<string> {
    try {
      const response = await this.ai.models.generateContent({
        model: this.modelId,
        contents: `Analyze this financial summary for a Mom & Baby shop in Vietnam and give 3 short, actionable tips (bullet points) to improve profit or manage cash flow better. Keep it friendly and encouraging. Data: ${summary}`,
        config: {
          temperature: 0.7,
          maxOutputTokens: 300
        }
      });
      return response.text || "Không có phản hồi từ AI.";
    } catch (e) {
      return "Hiện tại AI đang bận, vui lòng thử lại sau!";
    }
  }
}
