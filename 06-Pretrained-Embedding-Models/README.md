# Lab 06: Leveraging Pretrained Embedding Models for Your Data and Use Cases

**RSNA 2026 Deep Learning Lab**

| | |
| --- | --- |
| **Date** | Tuesday, December 1, 2026 |
| **Time** | 4:30 – 5:30 PM (U.S. Central Time) |
| **Level** | Advanced |

> Dates and times may change. Please check the official RSNA 2026 Annual Meeting program for the latest schedule.

## Faculty

- **Moderator:** Jason Klotzer — Google
- **Presenter:** Kenneth Philbrick, PhD — Google

## Overview

This interactive workshop shows how to use general-purpose, open-weight, pretrained radiology-specific models to build a specific AI application, with an emphasis on how the approach generalizes to any use case. The session runs in a Colab notebook, and the application is built with public data.

Specific learning areas include how to call and adapt the pretrained model, the importance of training data curation, validation techniques, and operating point selection. This year's edition features updated models and data.

## Learning Objectives

By the end of this session, participants will be able to:

1. Demonstrate how to adapt and deploy open-weight, pretrained radiology-specific AI models using public datasets and Colab notebooks.
2. Evaluate the impact of training data curation, validation strategies, and operating point selection on model performance and generalizability across clinical use cases.

## Materials

| Material | Link |
| --- | --- |
| Notebook (`pretrained_embedding_models.ipynb`) | [![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/RSNA/AI-Deep-Learning-Lab-2026/blob/main/06-Pretrained-Embedding-Models/pretrained_embedding_models.ipynb) |

The notebook classifies findings in chest X-rays from the [NIH-14 dataset](https://nihcc.app.box.com/v/ChestXray-NIHCC) with embeddings from [MedSigLIP](https://developers.google.com/health-ai-developer-foundations/medsiglip) and EmbeddingGemma 2. It has four parts:

1. Train and evaluate logistic regression classifiers on precomputed embeddings.
2. Train and evaluate neural network classifiers on the same embeddings, and explore the predictions interactively. An optional explainability heat map (Grad-CAM) shows which regions of an image contributed most to the score.
3. Classify images zero-shot by comparing image embeddings with text embeddings.
4. Explore individual images with MedGemma 1.5.

## Before the Session

- Bring a laptop with a recent version of the [Chrome browser](https://www.google.com/chrome/).
- Make sure you can sign in to a Google account, which you need to run notebooks in [Google Colab](https://colab.research.google.com/).
- The notebook loads models from Hugging Face. If you don't have a Hugging Face account, [create one for free](https://huggingface.co/join). Then accept the usage conditions on the [MedSigLIP](https://huggingface.co/google/medsiglip-448) and [MedGemma 1.5](https://huggingface.co/google/medgemma-1.5-4b-it) model pages, and create a `read` access token in your [Hugging Face settings](https://huggingface.co/settings/tokens).
- The notebook needs a GPU. In Colab, choose **Runtime → Change runtime type → T4 GPU** (free) before you run any cell.

---

[← Back to all labs](../README.md)
